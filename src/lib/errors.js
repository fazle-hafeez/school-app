// Lambe network error ko chhota aur saaf message banata hai
export function friendlyError(error) {
  const message = typeof error === 'string' ? error : error?.message ?? '';
  if (/network request failed|failed to fetch|fetch failed|failed to send a request|AuthRetryableFetchError|java\.net|unable to resolve host/i.test(message)) {
    return 'No internet connection. Please check your network and try again.';
  }
  return message || 'Something went wrong. Please try again.';
}