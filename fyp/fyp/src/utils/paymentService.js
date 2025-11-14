import axios from 'axios';

const API_BASE = 'http://localhost/FYPs/backend/api';

const getAuthHeaders = () => {
  const token = localStorage.getItem('token');
  const headers = {
    'Content-Type': 'application/json'
  };
  
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
    console.log('✓ Token found, sending authorization header');
  } else {
    console.warn('No token in localStorage - User may not be logged in');
  }
  
  return headers;
};

export const paymentService = {
  // Get all available products
  getProducts: async () => {
    try {
      const response = await axios.get(`${API_BASE}/products.php`);
      return response.data;
    } catch (error) {
      console.error('Error fetching products:', error);
      throw error;
    }
  },

  // Get subscription status
  getSubscriptionStatus: async () => {
    try {
      const response = await axios.get(`${API_BASE}/subscription-status.php`, {
        headers: getAuthHeaders()
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching subscription status:', error);
      throw error;
    }
  },

  // Create payment intent
  createPayment: async (productID, paymentMethod, paymentGateway, walletType) => {
    try {
      const payload = {
        productID,
        paymentMethod,
        // Remove paymentGateway - not needed by backend
      };
      
      // Add walletType for eWallet payments
      if (walletType) {
        payload.walletType = walletType;
      }
      
      console.log('Creating payment with:', {
        productID,
        paymentMethod,
        walletType,
        payload
      });
      
      const response = await axios.post(
        `${API_BASE}/create-payment.php`,
        payload,
        {
          headers: getAuthHeaders()
        }
      );
      console.log('Payment created successfully:', response.data);
      return response.data;
    } catch (error) {
      console.error('Error creating payment:', error);
      console.error('Response data:', error.response?.data);
      throw error;
    }
  },

  // Confirm payment
  confirmPayment: async (paymentID, paymentIntentID) => {
    try {
      const response = await axios.post(
        `${API_BASE}/confirm-payment.php`,
        {
          paymentID,
          paymentIntentID
        },
        {
          headers: getAuthHeaders()
        }
      );
      return response.data;
    } catch (error) {
      console.error('Error confirming payment:', error);
      throw error;
    }
  },

  // Check payment status (for eWallet payments that require async confirmation)
  checkPaymentStatus: async (paymentID) => {
    try {
      const response = await axios.post(
        `${API_BASE}/check-payment-status.php`,
        {
          paymentID
        },
        {
          headers: getAuthHeaders()
        }
      );
      return response.data;
    } catch (error) {
      console.error('Error checking payment status:', error);
      throw error;
    }
  },

  // Create HitPay payment (for eWallet)
  createHitPayPayment: async (productID, amount, currency = 'MYR') => {
    try {
      const token = localStorage.getItem('token');
      console.log('HitPay Payment Debug:', {
        productID,
        amount,
        currency,
        tokenExists: !!token,
        tokenStart: token ? token.substring(0, 20) + '...' : 'NO TOKEN'
      });

      const response = await axios.post(
        `${API_BASE}/hitpay-payment.php`,
        {
          productID,
          amount,
          currency
        },
        {
          headers: getAuthHeaders()
        }
      );
      return response.data;
    } catch (error) {
      console.error('Error creating HitPay payment:', error);
      console.error('Error details:', {
        status: error.response?.status,
        statusText: error.response?.statusText,
        data: error.response?.data
      });
      console.error('Full error response:', JSON.stringify(error.response?.data, null, 2));
      throw error;
    }
  },

  // Handle HitPay payment response
  handleHitPayResponse: async (paymentID, status) => {
    try {
      const response = await axios.post(
        `${API_BASE}/hitpay-callback.php`,
        {
          paymentID,
          status
        },
        {
          headers: getAuthHeaders()
        }
      );
      return response.data;
    } catch (error) {
      console.error('Error handling HitPay response:', error);
      throw error;
    }
  }
};

