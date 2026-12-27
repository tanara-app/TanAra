// Who is signed in on this device (app.js says it once).
let session = { email: null, signOut: null, local: true };
export const setSession = s => { session = s; };
export const getSession = () => session;
