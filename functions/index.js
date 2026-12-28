"use strict";
/* Backend de notificaciones de Couple Missions (Cloud Functions v2).
 *
 * Flujo: cuando el documento salas/{roomCode} cambia y trae un
 * juego.lastEvent NUEVO (id distinto al anterior y distinto de
 * lastNotifiedEventId), se notifica por FCM a los tokens de los OTROS
 * miembros de la sala — nunca al autor del evento. Idempotente: el mismo
 * evento no se reenvía aunque la función se reintente.
 *
 * Tokens: usuarios/{uid}/tokens/{tokenHash} { token, roomCode, ... }
 * Registro: salas/{roomCode}/notificaciones/{eventId}
 */
const { onDocumentUpdated } = require("firebase-functions/v2/firestore");
const { logger } = require("firebase-functions");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");

initializeApp();
const db = getFirestore();

const APP_URL = "https://joseantonioapicazo-blip.github.io/couple-missions-game/";

const EVENT_TITLES = {
  mission_created: "🎯 Nueva misión para ti",
  mission_random: "🎲 ¡Misión aleatoria nueva!",
  mission_edited: "✏️ Misión actualizada",
  mission_deleted: "🗑️ Misión borrada",
  evidence_uploaded: "📸 Evidencia por aprobar",
  mission_approved: "✅ ¡Misión aprobada!",
  mission_rejected: "↩️ Evidencia rechazada",
  reward_created: "🎁 Nueva recompensa",
  reward_redeemed: "🎁 Recompensa canjeada",
  place_added: "📍 Nuevo lugar de la pareja",
};

exports.notificarEventoSala = onDocumentUpdated(
  { document: "salas/{roomCode}", region: "us-central1" },
  async (event) => {
    const roomCode = event.params.roomCode;
    const before = event.data.before.data() || {};
    const after = event.data.after.data() || {};
    const lastEvent = after.juego && after.juego.lastEvent;
    if (!lastEvent || !lastEvent.id) return;

    const prevEvent = before.juego && before.juego.lastEvent;
    if (prevEvent && prevEvent.id === lastEvent.id) return; // no es nuevo
    if (after.lastNotifiedEventId === lastEvent.id) return; // ya notificado

    const members = after.members || {};
    const authorUid = lastEvent.byUid || after.juegoActualizadoPor || "";
    const recipientUids = Object.keys(members).filter((uid) => uid !== authorUid);

    const roomRef = db.collection("salas").doc(roomCode);
    const logRef = roomRef.collection("notificaciones").doc(lastEvent.id);

    // Reclama el evento de forma atómica para no duplicar envíos en reintentos.
    const claimed = await db.runTransaction(async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists) return false;
      if (snap.data().lastNotifiedEventId === lastEvent.id) return false;
      tx.update(roomRef, { lastNotifiedEventId: lastEvent.id });
      tx.set(logRef, {
        eventId: lastEvent.id,
        type: lastEvent.type || "",
        byUid: authorUid,
        byName: lastEvent.byName || "",
        summary: lastEvent.summary || "",
        recipients: recipientUids,
        status: "procesando",
        createdAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      return true;
    });
    if (!claimed) return;

    if (!recipientUids.length) {
      await logRef.set({ status: "sin-destinatarios" }, { merge: true });
      logger.info("Evento sin otros miembros en la sala", { roomCode, eventId: lastEvent.id });
      return;
    }

    // Tokens de los otros miembros (solo los registrados para esta sala o sin sala).
    const tokenDocs = [];
    for (const uid of recipientUids) {
      const snap = await db.collection("usuarios").doc(uid).collection("tokens").get();
      snap.forEach((doc) => {
        const data = doc.data();
        if (data.token && (!data.roomCode || data.roomCode === roomCode))
          tokenDocs.push({ ref: doc.ref, token: data.token, uid });
      });
    }
    if (!tokenDocs.length) {
      await logRef.set({ status: "sin-tokens" }, { merge: true });
      logger.info("Destinatarios sin tokens FCM", { roomCode, recipientUids });
      return;
    }

    const title = EVENT_TITLES[lastEvent.type] || "💘 Couple Missions";
    const authorName = lastEvent.byName || "Tu pareja";
    const body = lastEvent.summary
      ? `${authorName}: ${lastEvent.summary}`
      : `${authorName} hizo un cambio en su sala.`;
    const message = {
      tokens: tokenDocs.map((t) => t.token),
      notification: { title, body },
      data: {
        title, body,
        eventId: lastEvent.id,
        type: String(lastEvent.type || ""),
        missionId: String(lastEvent.missionId || ""),
        roomCode,
        url: APP_URL,
      },
      webpush: { fcmOptions: { link: APP_URL } },
    };

    const response = await getMessaging().sendEachForMulticast(message);
    let invalid = 0;
    await Promise.all(response.responses.map(async (res, i) => {
      if (res.success) return;
      const code = res.error && res.error.code;
      if (code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token" ||
          code === "messaging/invalid-argument") {
        invalid++;
        await tokenDocs[i].ref.delete().catch(() => {});
      }
    }));
    await logRef.set({
      status: "enviado",
      successCount: response.successCount,
      failureCount: response.failureCount,
      invalidTokensRemoved: invalid,
      sentAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    logger.info("Notificación enviada", {
      roomCode, eventId: lastEvent.id,
      success: response.successCount, failure: response.failureCount,
    });
  }
);
