import { createSlice } from '@reduxjs/toolkit';

// The access token lives only in memory. On reload the app restores the
// session from the httpOnly refresh cookie, so nothing sensitive sits in
// localStorage where an injected script could read it.
const initialState = { status: 'booting', accessToken: null, user: null, org: null };

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    tokenRefreshed(state, { payload }) {
      state.status = 'authenticated';
      state.accessToken = payload.accessToken;
      state.user = payload.user;
      state.org = payload.org;
    },
    sessionCleared(state) {
      state.status = 'anonymous';
      state.accessToken = null;
      state.user = null;
      state.org = null;
    },
    profileUpdated(state, { payload }) {
      if (payload.user) state.user = payload.user;
      if (payload.org) state.org = payload.org;
    },
  },
});

export const { tokenRefreshed, sessionCleared, profileUpdated } = authSlice.actions;
export default authSlice.reducer;

export const selectAuth = (s) => s.auth;
export const selectIsAdmin = (s) => ['owner', 'admin'].includes(s.auth.user?.role);
