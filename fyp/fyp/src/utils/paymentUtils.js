/**
 * Frontend Payment Utilities
 * Helper functions for payment UI and validation
 */

/**
 * Format amount as currency
 * @param {number} amount - Amount in dollars
 * @param {string} currency - Currency code (default: USD)
 * @returns {string} - Formatted currency string
 */
export const formatCurrency = (amount, currency = 'USD') => {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: currency,
  }).format(amount);
};

/**
 * Parse error response from API
 * @param {any} error - Error from axios
 * @returns {string} - Error message
 */
export const parsePaymentError = (error) => {
  if (error.response?.data?.error) {
    return error.response.data.error;
  }
  
  if (error.response?.status === 401) {
    return 'Your session has expired. Please login again.';
  }
  
  if (error.response?.status === 404) {
    return 'Product not found.';
  }
  
  if (error.response?.status === 500) {
    return 'Server error. Please try again later.';
  }
  
  return error.message || 'An error occurred during payment.';
};

/**
 * Validate card details
 * @param {object} cardElement - Stripe CardElement
 * @returns {boolean} - Is valid
 */
export const validateCardElement = (cardElement) => {
  return cardElement !== null;
};

/**
 * Check if subscription is expired
 * @param {string} endDate - Subscription end date
 * @returns {boolean} - Is expired
 */
export const isSubscriptionExpired = (endDate) => {
  if (!endDate) return true;
  return new Date(endDate) < new Date();
};

/**
 * Calculate days remaining in subscription
 * @param {string} endDate - Subscription end date
 * @returns {number} - Days remaining (0 if expired)
 */
export const getDaysRemaining = (endDate) => {
  if (!endDate) return 0;
  
  const end = new Date(endDate);
  const now = new Date();
  const diffTime = end - now;
  
  if (diffTime <= 0) return 0;
  
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
};

/**
 * Get subscription badge color
 * @param {string} tier - Subscription tier
 * @returns {string} - CSS color class or hex value
 */
export const getSubscriptionColor = (tier) => {
  const colors = {
    'free': '#999999',
    'premium': '#6366f1',
    'pro': '#f59e0b',
    'enterprise': '#8b5cf6'
  };
  
  return colors[tier] || colors['free'];
};

/**
 * Get subscription badge text
 * @param {string} tier - Subscription tier
 * @returns {string} - Display text
 */
export const getSubscriptionLabel = (tier) => {
  const labels = {
    'free': 'Free',
    'premium': 'Premium',
    'pro': 'Pro',
    'enterprise': 'Enterprise'
  };
  
  return labels[tier] || 'Free';
};

/**
 * Format payment status for display
 * @param {string} status - Payment status
 * @returns {string} - Display text
 */
export const formatPaymentStatus = (status) => {
  const statusMap = {
    'pending': 'Pending',
    'completed': 'Completed',
    'failed': 'Failed',
    'refunded': 'Refunded'
  };
  
  return statusMap[status] || status;
};

/**
 * Get payment status icon class
 * @param {string} status - Payment status
 * @returns {string} - Icon class name
 */
export const getPaymentStatusIcon = (status) => {
  const icons = {
    'pending': 'clock',
    'completed': 'check-circle',
    'failed': 'x-circle',
    'refunded': 'undo'
  };
  
  return icons[status] || 'question-circle';
};

/**
 * Validate email format
 * @param {string} email - Email address
 * @returns {boolean} - Is valid email
 */
export const validateEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

/**
 * Check if payment amount is within valid range
 * @param {number} amount - Payment amount
 * @returns {boolean} - Is valid
 */
export const isValidPaymentAmount = (amount) => {
  return amount > 0 && amount <= 999999.99;
};

/**
 * Get payment method icon
 * @param {string} method - Payment method
 * @returns {string} - Icon name
 */
export const getPaymentMethodIcon = (method) => {
  const icons = {
    'credit_card': 'credit-card',
    'ewallet': 'wallet'
  };
  
  return icons[method] || 'credit-card';
};

/**
 * Retry payment logic
 * @param {function} paymentFn - Payment function to retry
 * @param {number} maxRetries - Maximum retry attempts
 * @returns {Promise} - Result of payment function
 */
export const retryPayment = async (paymentFn, maxRetries = 3) => {
  let lastError;
  
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await paymentFn();
    } catch (error) {
      lastError = error;
      
      // Don't retry on client errors
      if (error.response?.status && error.response.status < 500) {
        throw error;
      }
      
      // Wait before retrying (exponential backoff)
      if (i < maxRetries - 1) {
        await new Promise(resolve => 
          setTimeout(resolve, Math.pow(2, i) * 1000)
        );
      }
    }
  }
  
  throw lastError;
};

/**
 * Format product name for display
 * @param {object} product - Product object
 * @returns {string} - Formatted product name
 */
export const formatProductName = (product) => {
  if (!product) return '';
  
  let name = product.productName || '';
  
  if (product.durationDays) {
    if (product.durationDays === 365) {
      name += ' (Yearly)';
    } else if (product.durationDays === 30) {
      name += ' (Monthly)';
    } else {
      name += ` (${product.durationDays} days)`;
    }
  } else {
    name += ' (Lifetime)';
  }
  
  return name;
};

/**
 * Check payment support for tier
 * @param {string} tier - User subscription tier
 * @returns {boolean} - Can make payment
 */
export const canMakePremiumPayment = (tier) => {
  const premiumTiers = ['premium', 'pro', 'enterprise'];
  return !premiumTiers.includes(tier);
};
