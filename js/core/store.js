// ============================================================================
// store.js — a tiny "reactive store"
// ============================================================================
//
// A store holds values that are not states, like fps or the number of
// training samples. "Reactive" means: whenever a value changes, every
// subscriber is told, so the screen can update itself.
//
//   const values = createStore({ fps: 0, samples: 0 });
//   values.subscribe((now, before) => console.log(before.fps, '→', now.fps));
//   values.set({ fps: 30 });                          // logs: 0 → 30
//   values.set(old => ({ samples: old.samples + 1 })); // update based on the old value
//   values.get().fps;                                  // → 30
//
// set() only changes the keys you pass; the rest stays as it was.
// Each set() makes a NEW object (instead of changing the old one), so a
// subscriber can still compare the old and new values.
// ============================================================================

export function createStore(initialValues) {
  let current = { ...initialValues };
  const listeners = new Set();

  return {
    get: () => current,

    set(patch) {
      const previous = current;
      const changes = typeof patch === 'function' ? patch(current) : patch;
      current = { ...current, ...changes };
      listeners.forEach(listener => listener(current, previous));
    },

    // Returns a function that stops listening
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }
  };
}
