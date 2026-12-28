import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { sessionCleared, tokenRefreshed } from './authSlice';

const raw = fetchBaseQuery({
  baseUrl: '/api',
  credentials: 'include',
  prepareHeaders: (headers, { getState }) => {
    const token = getState().auth.accessToken;
    if (token) headers.set('Authorization', `Bearer ${token}`);
    return headers;
  },
});

// One refresh at a time: concurrent 401s wait for the same refresh call.
let refreshing = null;

export async function refreshSession(dispatch) {
  if (!refreshing) {
    refreshing = fetch('/api/auth/refresh', { method: 'POST', credentials: 'include' })
      .then(async (r) => (r.status === 200 ? r.json() : null))
      .catch(() => null)
      .finally(() => {
        setTimeout(() => (refreshing = null), 0);
      });
  }
  const data = await refreshing;
  if (data) dispatch(tokenRefreshed(data));
  else dispatch(sessionCleared());
  return data;
}

const baseQuery = async (args, api, extra) => {
  let result = await raw(args, api, extra);
  const url = typeof args === 'string' ? args : args.url;
  if (result.error && result.error.status === 401 && !url.startsWith('/auth/')) {
    const data = await refreshSession(api.dispatch);
    if (data) result = await raw(args, api, extra);
  }
  return result;
};

/** Human-readable message from an RTK Query error. */
export function errorMessage(err, fallback = 'Something went wrong') {
  if (!err) return fallback;
  if (err.data && err.data.error) return err.data.error;
  if (err.status === 'FETCH_ERROR') return 'Cannot reach the server. Check your connection.';
  return fallback;
}

export const api = createApi({
  reducerPath: 'api',
  baseQuery,
  tagTypes: ['Records', 'Record', 'Products', 'Team', 'Org', 'Usage', 'Stats', 'Me', 'Customers', 'Invoices', 'Finance', 'Messages', 'Marketing'],
  endpoints: (b) => ({
    // auth
    login: b.mutation({ query: (body) => ({ url: '/auth/login', method: 'POST', body }) }),
    register: b.mutation({ query: (body) => ({ url: '/auth/register', method: 'POST', body }) }),
    logout: b.mutation({ query: () => ({ url: '/auth/logout', method: 'POST' }) }),
    me: b.query({ query: () => '/auth/me', providesTags: ['Me'] }),
    updateMe: b.mutation({ query: (body) => ({ url: '/auth/me', method: 'PATCH', body }), invalidatesTags: ['Me'] }),
    changePassword: b.mutation({ query: (body) => ({ url: '/auth/change-password', method: 'POST', body }) }),

    // records
    records: b.query({ query: (params) => ({ url: '/records', params }), providesTags: ['Records'] }),
    record: b.query({ query: (id) => `/records/${id}`, providesTags: (_r, _e, id) => [{ type: 'Record', id }] }),
    saveRecord: b.mutation({
      query: ({ id, body }) => ({ url: id ? `/records/${id}` : '/records', method: id ? 'PATCH' : 'POST', body }),
      invalidatesTags: (_r, _e, { id }) => ['Records', 'Stats', 'Customers', ...(id ? [{ type: 'Record', id }] : [])],
    }),
    deleteRecord: b.mutation({ query: (id) => ({ url: `/records/${id}`, method: 'DELETE' }), invalidatesTags: ['Records', 'Stats', 'Customers'] }),
    voidRecord: b.mutation({
      query: ({ id, reason }) => ({ url: `/records/${id}/void`, method: 'POST', body: { reason } }),
      invalidatesTags: (_r, _e, { id }) => ['Records', 'Stats', 'Customers', { type: 'Record', id }],
    }),
    summarize: b.mutation({
      query: ({ id, regenerate }) => ({ url: `/records/${id}/summary`, method: 'POST', body: { regenerate } }),
      invalidatesTags: (_r, _e, { id }) => [{ type: 'Record', id }, 'Usage', 'Me'],
    }),

    // catalogue, team, org
    products: b.query({ query: (all) => ({ url: '/products', params: all ? { all: 1 } : {} }), providesTags: ['Products'] }),
    saveProduct: b.mutation({
      query: ({ id, ...body }) => ({ url: id ? `/products/${id}` : '/products', method: id ? 'PUT' : 'POST', body }),
      invalidatesTags: ['Products'],
    }),
    archiveProduct: b.mutation({ query: (id) => ({ url: `/products/${id}`, method: 'DELETE' }), invalidatesTags: ['Products'] }),
    team: b.query({ query: () => '/team', providesTags: ['Team'] }),
    addMember: b.mutation({ query: (body) => ({ url: '/team', method: 'POST', body }), invalidatesTags: ['Team'] }),
    updateMember: b.mutation({ query: ({ id, ...body }) => ({ url: `/team/${id}`, method: 'PATCH', body }), invalidatesTags: ['Team', 'Usage'] }),
    resetMemberPassword: b.mutation({ query: (id) => ({ url: `/team/${id}/reset-password`, method: 'POST' }) }),
    org: b.query({ query: () => '/org', providesTags: ['Org'] }),
    updateOrg: b.mutation({ query: (body) => ({ url: '/org', method: 'PATCH', body }), invalidatesTags: ['Org', 'Me'] }),
    reference: b.query({ query: () => '/org/reference' }),
    audit: b.query({ query: () => '/org/audit' }),
    usage: b.query({ query: () => '/usage', providesTags: ['Usage'] }),
    updateBilling: b.mutation({ query: (body) => ({ url: '/org/billing', method: 'PATCH', body }), invalidatesTags: ['Org', 'Me', 'Invoices'] }),

    // customers
    customers: b.query({ query: (params) => ({ url: '/customers', params }), providesTags: ['Customers'] }),
    customerLookup: b.query({ query: (q) => ({ url: '/customers/lookup', params: { q } }), providesTags: ['Customers'] }),
    customer: b.query({ query: (id) => `/customers/${id}`, providesTags: ['Customers', 'Invoices', 'Messages', 'Records'] }),
    saveCustomer: b.mutation({
      query: ({ id, ...body }) => ({ url: id ? `/customers/${id}` : '/customers', method: id ? 'PUT' : 'POST', body }),
      invalidatesTags: ['Customers', 'Marketing'],
    }),
    customerAction: b.mutation({
      query: ({ id, action }) => ({ url: `/customers/${id}/${action}`, method: 'POST' }),
      invalidatesTags: ['Customers', 'Messages', 'Marketing'],
    }),
    importCustomers: b.mutation({ query: () => ({ url: '/customers/import-records', method: 'POST' }), invalidatesTags: ['Customers', 'Records', 'Record', 'Marketing'] }),
    customerFromRecord: b.mutation({ query: (id) => ({ url: `/customers/from-record/${id}`, method: 'POST' }), invalidatesTags: ['Customers', 'Records', 'Record'] }),

    // invoices
    invoices: b.query({ query: (params) => ({ url: '/invoices', params }), providesTags: ['Invoices'] }),
    invoice: b.query({ query: (id) => `/invoices/${id}`, providesTags: ['Invoices'] }),
    newInvoice: b.query({ query: (params) => ({ url: '/invoices/new', params }), keepUnusedDataFor: 0 }),
    saveInvoice: b.mutation({
      query: ({ id, ...body }) => ({ url: id ? `/invoices/${id}` : '/invoices', method: id ? 'PUT' : 'POST', body }),
      invalidatesTags: ['Invoices', 'Customers'],
    }),
    deleteInvoice: b.mutation({ query: (id) => ({ url: `/invoices/${id}`, method: 'DELETE' }), invalidatesTags: (r, e) => (e ? [] : ['Invoices', 'Finance', 'Customers']) }),
    // issue, send, void, duplicate, payments
    invoiceAction: b.mutation({
      query: ({ id, action, method = 'POST', body }) => ({ url: `/invoices/${id}/${action}`, method, body }),
      invalidatesTags: ['Invoices', 'Finance', 'Messages', 'Customers'],
    }),

    // finance
    finance: b.query({ query: (params) => ({ url: '/finance/summary', params }), providesTags: ['Finance'] }),
    expenses: b.query({ query: (params) => ({ url: '/finance/expenses', params }), providesTags: ['Finance'] }),
    saveExpense: b.mutation({
      query: ({ id, ...body }) => ({ url: id ? `/finance/expenses/${id}` : '/finance/expenses', method: id ? 'PUT' : 'POST', body }),
      invalidatesTags: ['Finance'],
    }),
    deleteExpense: b.mutation({ query: (id) => ({ url: `/finance/expenses/${id}`, method: 'DELETE' }), invalidatesTags: ['Finance'] }),

    // messages and marketing
    messages: b.query({ query: (params) => ({ url: '/messages', params }), providesTags: ['Messages'] }),
    sendMessage: b.mutation({ query: (body) => ({ url: '/messages/send', method: 'POST', body }), invalidatesTags: ['Messages'] }),
    logMessage: b.mutation({ query: (body) => ({ url: '/messages/log', method: 'POST', body }), invalidatesTags: ['Messages'] }),
    retryMessage: b.mutation({ query: (id) => ({ url: `/messages/${id}/retry`, method: 'POST' }), invalidatesTags: ['Messages'] }),
    marketing: b.query({ query: () => '/marketing', providesTags: ['Marketing'] }),
    audience: b.query({ query: (body) => ({ url: '/marketing/audience', method: 'POST', body }), providesTags: ['Marketing', 'Customers'] }),
    saveCampaign: b.mutation({
      query: ({ id, ...body }) => ({ url: id ? `/marketing/campaigns/${id}` : '/marketing/campaigns', method: id ? 'PUT' : 'POST', body }),
      invalidatesTags: ['Marketing'],
    }),
    deleteCampaign: b.mutation({ query: (id) => ({ url: `/marketing/campaigns/${id}`, method: 'DELETE' }), invalidatesTags: ['Marketing'] }),
    campaignAction: b.mutation({
      query: ({ id, action, body }) => ({ url: `/marketing/campaigns/${id}/${action}`, method: 'POST', body: body || {} }),
      invalidatesTags: ['Marketing', 'Messages'],
    }),
    saveAutomations: b.mutation({ query: (body) => ({ url: '/marketing/automations', method: 'PUT', body }), invalidatesTags: ['Marketing', 'Messages'] }),
    remindersPreview: b.query({ query: () => '/marketing/automations/preview', providesTags: ['Marketing', 'Invoices', 'Messages'] }),
    runReminders: b.mutation({ query: () => ({ url: '/marketing/automations/run', method: 'POST' }), invalidatesTags: ['Marketing', 'Messages'] }),
    stats: b.query({ query: () => '/stats', providesTags: ['Stats'] }),
  }),
});

export const {
  useLoginMutation, useRegisterMutation, useLogoutMutation, useMeQuery, useUpdateMeMutation, useChangePasswordMutation,
  useRecordsQuery, useRecordQuery, useSaveRecordMutation, useDeleteRecordMutation, useVoidRecordMutation, useSummarizeMutation,
  useProductsQuery, useSaveProductMutation, useArchiveProductMutation,
  useTeamQuery, useAddMemberMutation, useUpdateMemberMutation, useResetMemberPasswordMutation,
  useOrgQuery, useUpdateOrgMutation, useReferenceQuery, useAuditQuery, useUsageQuery, useStatsQuery, useUpdateBillingMutation,
  useCustomersQuery, useCustomerLookupQuery, useCustomerQuery, useSaveCustomerMutation, useCustomerActionMutation, useImportCustomersMutation, useCustomerFromRecordMutation,
  useInvoicesQuery, useInvoiceQuery, useNewInvoiceQuery, useSaveInvoiceMutation, useDeleteInvoiceMutation, useInvoiceActionMutation,
  useFinanceQuery, useExpensesQuery, useSaveExpenseMutation, useDeleteExpenseMutation,
  useMessagesQuery, useSendMessageMutation, useLogMessageMutation, useRetryMessageMutation,
  useMarketingQuery, useAudienceQuery, useSaveCampaignMutation, useDeleteCampaignMutation, useCampaignActionMutation,
  useSaveAutomationsMutation, useRemindersPreviewQuery, useRunRemindersMutation,
} = api;

/**
 * Fetch a file that needs the session (PDF, CSV) and save or open it. The
 * token lives in memory, so a plain link cannot be used.
 */
export const fetchFile = (path, filename) => async (dispatch, getState) => {
  const get = () => fetch(`/api${path}`, { headers: { Authorization: `Bearer ${getState().auth.accessToken}` } });
  let res = await get();
  if (res.status === 401 && (await refreshSession(dispatch))) res = await get();
  if (!res.ok) throw { data: await res.json().catch(() => null) };
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
};
