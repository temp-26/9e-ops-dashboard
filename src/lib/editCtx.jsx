import { createContext, useContext } from 'react';

// Production default: inert. Nothing in the real app provides EditCtx, so every component
// that calls useEdit() here just sees { ready: false } and renders exactly as before -- these
// files are safe to drop into the real repo even before anyone wires up live editing on it.
export const EditCtx = createContext({
  editMode: false,
  setEditMode: () => {},
  ready: false,
  saveRecord: async () => {},
  deleteRecord: async () => {},
});
export const useEdit = () => useContext(EditCtx);
