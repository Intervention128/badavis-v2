/** useFetch for our API: also notices if the session has ended. */
export const useApi = createUseFetch({ onResponseError: noticeSessionEnd })
