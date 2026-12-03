// ============================================================================
// machine.js — a tiny "finite state machine"
// ============================================================================
//
// WHAT IS A STATE MACHINE?
// Something that is always in exactly ONE state (e.g. the camera is 'idle',
// 'requesting' or 'on'), and that can only move to another state through an
// event you explicitly allowed. For example:
//
//     idle ──REQUEST──▶ requesting ──GRANTED──▶ on
//
// WHY USE ONE?
// Camera and model loading are asynchronous: a callback can arrive late, when
// the visitor has already moved on. With a state machine, an event that makes
// no sense in the current state (e.g. GRANTED while the camera is 'idle') is
// simply ignored, so the app can never end up in an impossible situation.
//
// HOW TO MAKE ONE
//
//   const camera = createMachine({
//     id: 'camera',
//     initial: 'idle',
//     states: {
//       idle:       { on: { REQUEST: 'requesting' } },
//       requesting: { on: { GRANTED: 'on', ERROR: 'error' } },
//       ...
//     }
//   }, onChange);
//
//   camera.send('REQUEST');   // → true  (allowed: idle → requesting)
//   camera.send('REQUEST');   // → false (not listed for 'requesting': ignored)
//   camera.state;             // → 'requesting'
//   camera.is('on', 'idle');  // → false
//
// GUARDS
// Instead of a state name, a transition can be a FUNCTION that decides where
// to go. If it returns undefined, the transition is blocked:
//
//   TRAIN: () => enoughSamples() ? 'training' : undefined
//
// Optional per state: enter(payload, data) and exit(payload, data) hooks.
// ============================================================================

export function createMachine(config, onChange = () => {}) {
  let currentState = config.initial;
  let data = {};                         // extra info that travels with the machine (rarely used)
  const listeners = new Set([onChange]); // functions to call after every transition
  const history = [];                    // last 50 transitions, shown in the debug panel

  // Try to handle an event. Returns true if the state changed, false if the event was ignored.
  function send(event, payload = {}) {
    const stateConfig = config.states[currentState];
    let target = stateConfig?.on?.[event];

    // A guard function decides the target (or blocks by returning undefined)
    if (typeof target === 'function') {
      target = target(payload, data);
    }

    if (!target) {
      if (createMachine.debug) {
        console.debug(`[${config.id}] ignored ${event} in "${currentState}"`);
      }
      return false;
    }
    if (!config.states[target]) {
      // This is a bug in the transition table, not something a visitor can cause
      throw new Error(`[${config.id}] unknown state "${target}"`);
    }

    const from = currentState;
    stateConfig.exit?.(payload, data);

    currentState = target;
    data = { ...data, ...payload.data };

    history.push({ from, event, to: target, t: Math.round(performance.now()) });
    if (history.length > 50) history.shift();

    config.states[target].enter?.(payload, data);
    listeners.forEach(listener => listener({ id: config.id, from, to: target, event, payload }));
    return true;
  }

  // List every transition as { from, event, to } (for the debug panel and documentation)
  function table() {
    const rows = [];
    for (const [from, stateConfig] of Object.entries(config.states)) {
      for (const [event, to] of Object.entries(stateConfig.on || {})) {
        rows.push({ from, event, to: typeof to === 'function' ? '(guard)' : to });
      }
    }
    return rows;
  }

  return {
    id: config.id,
    send,
    get state() { return currentState; },
    get data() { return data; },

    // is('ready', 'loading') → true if the machine is in ANY of the given states
    is: (...stateNames) => stateNames.includes(currentState),

    // Is this event listed for the current state? (doesn't run guards)
    can: event => !!config.states[currentState]?.on?.[event],

    // Call `listener` after every transition. Returns a function that stops listening.
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    history,
    table
  };
}

// With ?debug in the URL, ignored events are logged to the console
createMachine.debug = new URLSearchParams(location.search).has('debug');
