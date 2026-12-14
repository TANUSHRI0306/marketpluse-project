import axios from 'axios';

export function getApiError(error) {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 403) {
      return { message: error.response.data?.error?.message || 'You do not have permission to perform this action.', fields: [] };
    }
    const responseError = error.response?.data?.error;
    if (responseError?.message) {
      return {
        message: responseError.message,
        fields: responseError.fields || [],
      };
    }
    if (!error.response) {
      return {
        message: 'Could not reach the MarketPulse API. Check that the backend is running and try again.',
        fields: [],
      };
    }
  }

  return { message: 'Something went wrong. Please try again.', fields: [] };
}
