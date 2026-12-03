// ============================================================================
// bus.js — the "event bus" between the inputs and the steps
// ============================================================================
//
// The camera models don't know which recipe step is active, and the steps
// don't know where the hand data comes from. The bus sits in between:
//
//   models.js  ── bus.emit('hand', hand) ──▶  bus  ──▶  chop.js: ctx.on('hand', hand => …)
//
// This pattern is called "publish / subscribe": one side publishes (emit),
// the other subscribes (on), and they never import each other.
//
// Events that are sent:
//   'hand'   a HandPose result, or null when no hand is seen
//   'face'   a FaceMesh result, or null when no face is seen
//   'shape'  the classifier's confidence per hand shape: { open, fist, pinch }
//
// Steps don't call bus.on() directly: they use ctx.on() (see main.js), which
// removes the listener automatically when the step ends.
// ============================================================================

// event name → Set of handler functions
const handlersByEvent = new Map();

export const bus = {
  // Start listening. Returns a function that stops listening again.
  on(event, handler) {
    if (!handlersByEvent.has(event)) handlersByEvent.set(event, new Set());
    handlersByEvent.get(event).add(handler);
    return () => handlersByEvent.get(event)?.delete(handler);
  },

  // Send `payload` to every handler of `event`.
  // One broken handler is logged but doesn't stop the others.
  emit(event, payload) {
    handlersByEvent.get(event)?.forEach(handler => {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[bus] ${event} handler failed`, err);
      }
    });
  },

  // How many handlers are listening to `event` (handy when debugging)
  count: event => handlersByEvent.get(event)?.size || 0
};
