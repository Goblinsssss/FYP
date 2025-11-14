import React, { useState, useEffect } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, CardElement, useStripe, useElements } from '@stripe/react-stripe-js';
import axios from 'axios';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import { CreditCard, CheckCircle, XCircle, Loader, Crown, Lock, Smartphone, ArrowRight, TrendingUp, Clock } from 'lucide-react';
import { paymentService } from '../../utils/paymentService';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/Subscription.css';
import '../../styles/LoadingSpinner.css';

// Tier configuration constants
const TIER_LEVELS = {
  'Free': 0,
  'Premium': 1,
  'Pro': 2
};

const TIER_PRICES = {
  'Premium': 49.99,
  'Pro': 99.90
};

const getTierFromProduct = (product) => {
  // Use unlockTier from database if available
  if (product?.unlockTier) {
    const tier = product.unlockTier.toLowerCase();
    if (tier === 'pro') return 'Pro';
    if (tier === 'premium') return 'Premium';
    if (tier === 'free') return 'Free';
  }
  
  // Fallback to product name parsing
  if (!product?.productName) return 'Free';
  const name = product.productName.toLowerCase();
  // Check for 'pro' first (must be exact 'pro', not 'premium')
  if (name.includes('pro') && !name.includes('premium')) return 'Pro';
  // Then check for 'premium'
  if (name.includes('premium')) return 'Premium';
  return 'Free';
};

const getTierLevel = (tierName) => {
  return TIER_LEVELS[tierName] || 0;
};

const calculateUpgradeCost = (currentTierName, selectedTierName) => {
  const currentPrice = TIER_PRICES[currentTierName] || 0;
  const selectedPrice = TIER_PRICES[selectedTierName] || 0;
  return selectedPrice - currentPrice;
};

// Stripe publishable key - This should come from your backend config
let stripePromise = null;

const getStripe = (publishableKey) => {
  if (!stripePromise && publishableKey) {
    stripePromise = loadStripe(publishableKey);
  }
  return stripePromise;
};

// Stripe Checkout Form Component
const StripeCheckoutForm = ({ product, paymentID, clientSecret, publishableKey, onSuccess, onError }) => {
  const stripe = useStripe();
  const elements = useElements();
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    
    if (!stripe || !elements) {
      return;
    }

    setProcessing(true);
    setError(null);

    try {
      const cardElement = elements.getElement(CardElement);
      
      console.log('Starting card payment with clientSecret');
      console.log('PaymentID:', paymentID);
      console.log('ClientSecret (first 20 chars):', clientSecret?.substring(0, 20));
      
      // Use confirmCardPayment with correct parameters for CardElement
      // This is the proper method for CardElement-based payments
      const { error: stripeError, paymentIntent } = await stripe.confirmCardPayment(clientSecret, {
        payment_method: {
          card: cardElement,
          billing_details: {
            email: 'customer@example.com'
          }
        }
      });

      if (stripeError) {
        console.error('Stripe error occurred:', stripeError);
        setError(stripeError.message);
        setProcessing(false);
        return;
      }

      console.log('Card confirmed. PaymentIntent status:', paymentIntent?.status);
      console.log('PaymentIntent:', paymentIntent);

      if (paymentIntent.status === 'succeeded') {
        console.log('✅ Payment succeeded with Stripe!');
        console.log('Confirming with backend...');
        
        // Confirm payment with backend
        try {
          const result = await paymentService.confirmPayment(paymentID, paymentIntent.id);
          console.log('Backend confirmation result:', result);
          
          if (result.success) {
            console.log('✅ Backend confirmed the payment!');
            // Return success with paymentID
            onSuccess({
              paymentID: paymentID,
              transactionID: paymentIntent.id,
              success: true
            });
          } else {
            console.error('Backend rejected payment:', result);
            onError(result.error || result.message || 'Payment confirmation failed');
          }
        } catch (err) {
          console.error('Backend API error:', err.message);
          console.error('Error response data:', err.response?.data);
          onError(err.response?.data?.error || err.response?.data?.message || 'Failed to confirm payment');
        }
      } else if (paymentIntent.status === 'requires_action') {
        console.log('Payment requires additional action (3D Secure)');
        // For requires_action, we need to handle the redirect
        onError('Payment requires additional verification. Please try again.');
      } else if (paymentIntent.status === 'processing') {
        console.log('Payment is processing');
        onError('Payment is being processed. Please wait...');
      } else if (paymentIntent.status === 'requires_payment_method') {
        console.log('Payment method required');
        onError('Payment method was declined. Please try a different card.');
      } else {
        console.log('Payment status:', paymentIntent.status);
        onError(`Payment incomplete. Status: ${paymentIntent.status}`);
      }
    } catch (err) {
      console.error('Unexpected error during payment:', err);
      onError(err.message || 'Payment failed');
    } finally {
      setProcessing(false);
    }
  };

  const cardElementOptions = {
    style: {
      base: {
        fontSize: '16px',
        color: '#424770',
        '::placeholder': {
          color: '#aab7c4',
        },
      },
      invalid: {
        color: '#9e2146',
      },
    },
  };

  return (
    <form onSubmit={handleSubmit} className="payment-form">
      <div className="card-element-container">
        <label className="card-label">Card Details</label>
        <CardElement options={cardElementOptions} />
      </div>
      
      {error && <div className="payment-error">{error}</div>}
      
      <button 
        type="submit" 
        className="pay-button" 
        disabled={!stripe || processing}
      >
        {processing ? (
          <>
            <Loader className="spinner" size={20} />
            <span>Processing...</span>
          </>
        ) : (
          <>
            <CreditCard size={20} />
            <span>Pay RM{parseFloat(product.price).toFixed(2)}</span>
          </>
        )}
      </button>
    </form>
  );
};

// Stripe E-Wallet Checkout Form Component
const StripeEwalletForm = ({ product, paymentID, clientSecret, stripe, onSuccess, onError, selectedWallet: initialWallet = 'grab', onWalletChange }) => {
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState(null);
  const [selectedWallet, setSelectedWalletLocal] = useState(initialWallet);

  // Only support GrabPay for simplicity
  const ewalletOptions = [
    { id: 'grab', name: 'GrabPay', icon: '💚', currency: 'myr' }
  ];

  // Handle wallet selection and notify parent
  const handleWalletSelect = (walletId) => {
    setSelectedWalletLocal(walletId);
    onWalletChange?.(walletId); // Notify parent component
  };

  const handlePayment = async (e) => {
    e.preventDefault();
    
    if (!stripe) {
      setError('Stripe not initialized');
      return;
    }

    if (!selectedWallet) {
      setError('Please select a payment method');
      onError?.('Please select a payment method');
      return;
    }

    setProcessing(true);
    setError(null);

    try {
      // For eWallet, confirmPayment will redirect to wallet app
      // This returns a promise that NEVER resolves when redirecting
      // So we just initiate it and the redirect happens automatically
      const confirmResult = stripe.confirmPayment({
        clientSecret: clientSecret,
        confirmParams: {
          return_url: `${window.location.origin}/subscription`,
          payment_method_data: {
            type: 'grabpay'  // Only GrabPay
          }
        }
      });

      // The user will be redirected to wallet app
      // When they return, the page will load and check payment status
      
    } catch (err) {
      let errorMessage = 'Payment failed';

      // Extract detailed error message
      if (err.response?.data?.error) {
        errorMessage = err.response.data.error;
      } else if (err.message) {
        errorMessage = err.message;
      }

      console.error('E-Wallet payment error:', err);
      setError(errorMessage);
      onError?.(errorMessage);
      setProcessing(false);
    }
  };

  return (
    <form onSubmit={handlePayment} className="payment-form ewallet-form">
      <div className="ewallet-options">
        <label className="card-label">Choose E-Wallet</label>
        <div className="wallet-buttons">
          {ewalletOptions.map((wallet) => (
            <button
              key={wallet.id}
              type="button"
              className={`wallet-option ${selectedWallet === wallet.id ? 'active' : ''}`}
              onClick={() => handleWalletSelect(wallet.id)}
            >
              <span className="wallet-icon">{wallet.icon}</span>
              <span className="wallet-name">{wallet.name}</span>
            </button>
          ))}
        </div>
      </div>
      
      {error && (
        <div className="payment-error">
          <XCircle size={18} style={{ marginRight: '8px' }} />
          {error}
        </div>
      )}
      
      <button 
        type="submit" 
        className="pay-button" 
        disabled={processing}
      >
        {processing ? (
          <>
            <Loader className="spinner" size={20} />
            <span>Processing...</span>
          </>
        ) : (
          <>
            <Smartphone size={20} />
            <span>Pay {getWalletCurrencySymbol(selectedWallet)}{parseFloat(getConvertedAmount(selectedWallet, product.price)).toFixed(2)}</span>
          </>
        )}
      </button>
    </form>
  );

  // Helper function to get currency name
  function getWalletCurrencyName(walletId) {
    const names = {
      grab: 'Malaysian Ringgit'
    };
    return names[walletId] || 'Malaysian Ringgit';
  }

  // Helper function to get currency symbol
  function getWalletCurrencySymbol(walletId) {
    const symbols = {
      grab: 'RM'   // Malaysian Ringgit
    };
    return symbols[walletId] || 'RM';
  }

  // Helper function to convert amount to wallet currency
  function getConvertedAmount(walletId, myrAmount) {
    const conversions = {
      grab: (amount) => amount  // MYR → MYR (no conversion)
    };
    const converter = conversions[walletId] || ((amount) => amount);
    return converter(parseFloat(myrAmount));
  }
};

// Wrapper for StripeEwalletForm that provides useStripe hook
const StripeEwalletFormWrapper = (props) => {
  const stripe = useStripe();
  return <StripeEwalletForm {...props} stripe={stripe} />;
};

// Payment Method Selection Component - ChatGPT Style
const PaymentMethodSelector = ({ product, onSelectMethod, selectedMethod }) => {
  const paymentMethods = [
    {
      id: 'card',
      name: 'Credit Card',
      description: 'Visa, Mastercard, American Express',
      icon: <CreditCard size={24} />,
      color: '#635bff'
    },
    {
      id: 'ewallet',
      name: 'E-Wallet',
      description: 'GrabPay, PayMaya, eNets & More',
      icon: <Smartphone size={24} />,
      color: '#00a855'
    }
  ];

  return (
    <div className="payment-methods-section">
      <h3 className="payment-methods-title">Select Payment Method</h3>
      <div className="payment-methods-grid">
        {paymentMethods.map((method) => (
          <button
            key={method.id}
            className={`payment-method-card ${selectedMethod === method.id ? 'active' : ''}`}
            onClick={() => onSelectMethod(method.id)}
            style={{
              borderColor: selectedMethod === method.id ? method.color : undefined,
              backgroundColor: selectedMethod === method.id ? `${method.color}10` : undefined
            }}
          >
            <div 
              className="payment-method-icon"
              style={{ color: method.color }}
            >
              {method.icon}
            </div>
            <div className="payment-method-content">
              <h4>{method.name}</h4>
              <p>{method.description}</p>
            </div>
            {selectedMethod === method.id && (
              <div className="payment-method-check">
                <CheckCircle size={20} style={{ color: method.color }} />
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );
};

// Plan Selection - ChatGPT Style with Card
const PlanSelector = ({ products, onSelectPlan, selectedPlan, currentTier }) => {
  // Map backend tier to our tier names
  let currentTierName = 'Free';
  if (currentTier) {
    const tier = currentTier.toLowerCase();
    // Map database tiers to our tier names
    if (tier === 'pro') currentTierName = 'Pro';
    else if (tier === 'premium') currentTierName = 'Premium';
    else if (tier === 'free' || tier === null) currentTierName = 'Free';
  }
  
  const currentTierLevel = getTierLevel(currentTierName);

  if (!products || products.length === 0) {
    return (
      <div className="plan-selection-section">
        <div className="plan-selector-header">
          <h2>Choose Your Plan</h2>
          <p>Select the perfect plan for your needs</p>
        </div>
        <div className="no-plans-message">
          <Lock size={48} />
          <h3>You're All Set!</h3>
          <p>
            {currentTierName === 'Pro' 
              ? 'You already have access to our highest tier (Pro). Thank you for your subscription!' 
              : 'No upgrade options available at this time.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="plan-selection-section">
      <div className="plan-selector-header">
        <h2>Choose Your Plan</h2>
        <p>Select the perfect plan for your needs</p>
      </div>
      
      <div className="plan-cards-grid">
        {products.map((product) => {
          const tierName = getTierFromProduct(product);
          const tierLevel = getTierLevel(tierName);
          const isCurrentPlan = tierLevel === currentTierLevel;
          const isUpgrade = tierLevel > currentTierLevel;
          const isDowngrade = tierLevel < currentTierLevel;

          return (
            <div 
              key={product.productID}
              className={`plan-card ${selectedPlan?.productID === product.productID ? 'selected' : ''} ${isCurrentPlan ? 'current-plan' : ''}`}
              onClick={() => !isCurrentPlan && onSelectPlan(product)}
              style={{ cursor: isCurrentPlan ? 'not-allowed' : 'pointer' }}
            >
              {/* Tier Status Badges */}
              {isCurrentPlan && (
                <div className="tier-badge tier-badge-current">
                  <CheckCircle size={14} />
                  <span>Current Plan</span>
                </div>
              )}
              {isUpgrade && !isCurrentPlan && currentTierLevel > 0 && (
                <div className="tier-badge tier-badge-upgrade">
                  <TrendingUp size={14} />
                  <span>Upgrade Available</span>
                </div>
              )}
              {isDowngrade && !isCurrentPlan && currentTierLevel > 1 && (
                <div className="tier-badge tier-badge-downgrade">
                  <span>Downgrade</span>
                </div>
              )}

              <div className="plan-card-header">
                <h3>{product.productName}</h3>
              </div>

              <div className="plan-price">
                <span className="currency">RM</span>
                <span className="amount">{parseFloat(product.price).toFixed(2)}</span>
                {product.durationDays && (
                  <span className="period">/{product.durationDays} days</span>
                )}
              </div>

              <p className="plan-description">
                {isDowngrade ? (
                  <span style={{ color: '#f59e0b', fontWeight: 600 }}>
                    Downgrades are available next month
                  </span>
                ) : (
                  product.description || 
                  (tierName === 'Pro' ? 'Monthly pro access to all features' : 
                   tierName === 'Premium' ? 'Monthly premium access to intermediate features' : 
                   'Basic free access')
                )}
              </p>

              <div className="plan-features">
                <div className="feature-item">
                  <CheckCircle size={18} />
                  <span>Unlock Tier: {tierName.toLowerCase()}</span>
                </div>
                {product.durationDays && (
                  <div className="feature-item">
                    <CheckCircle size={18} />
                    <span>Valid for {product.durationDays} days</span>
                  </div>
                )}
                <div className="feature-item">
                  <CheckCircle size={18} />
                  <span>Access all {tierName.toLowerCase()} features</span>
                </div>
              </div>

              <button 
                className={`plan-select-btn ${selectedPlan?.productID === product.productID ? 'selected' : ''} ${isCurrentPlan ? 'btn-current' : ''}`}
                disabled={isCurrentPlan}
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isCurrentPlan) onSelectPlan(product);
                }}
              >
                {isCurrentPlan ? (
                  <>
                    <CheckCircle size={18} />
                    <span>Your Current Plan</span>
                  </>
                ) : (
                  <>
                    <span>Select Plan</span>
                    <ArrowRight size={18} />
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

const Subscription = ({ onLogout }) => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [products, setProducts] = useState([]);
  const [subscriptionStatus, setSubscriptionStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [paymentData, setPaymentData] = useState(null);
  const [publishableKey, setPublishableKey] = useState(null);
  const [paymentMethod, setPaymentMethod] = useState('card');
  const [selectedWallet, setSelectedWallet] = useState('grab'); // Track selected wallet type
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [paymentError, setPaymentError] = useState(null);
  const [showPaymentMethods, setShowPaymentMethods] = useState(false);
  const [toast, setToast] = useState({ show: false, message: '', type: '' });

  // Extract user data from localStorage
  const [userData, setUserData] = useState(null);

  useEffect(() => {
    // Get user from localStorage
    const userJSON = localStorage.getItem('user');
    if (userJSON) {
      try {
        const user = JSON.parse(userJSON);
        setUserData(user);
        console.log('User loaded from localStorage:', user);
      } catch (error) {
        console.error('Failed to parse user from localStorage:', error);
      }
    } else {
      console.warn('No user data in localStorage');
    }
  }, []);

  const showToast = (message, type = 'success') => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast({ show: false, message: '', type: '' });
    }, 3000);
  };

  useEffect(() => {
    fetchData();
  }, []);

  // Check if user is returning from eWallet redirect
  useEffect(() => {
    const checkPendingPayment = async () => {
      const params = new URLSearchParams(window.location.search);
      const paymentIntentId = params.get('payment_intent');
      
      if (paymentIntentId) {
        // User is returning from eWallet authorization
        try {
          showToast('Checking payment status with Stripe...', 'info');
          
          // Wait longer for Stripe to fully process the payment (especially for eWallet)
          await new Promise(resolve => setTimeout(resolve, 5000));
          
          // Call our new endpoint to confirm the payment
          const token = localStorage.getItem('token');
          const response = await fetch(`http://localhost/FYPs/backend/api/confirm-ewallet-payment.php`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            credentials: 'include',
            body: JSON.stringify({
              paymentIntentID: paymentIntentId
            })
          });
          
          const result = await response.json();
          console.log('Payment confirmation result:', result);
          
          if (result.success && result.status === 'completed') {
            // Refresh user data to get updated subscription status
            await fetchData();
            
            // Clear the URL parameter so we don't check again on refresh
            window.history.replaceState({}, document.title, window.location.pathname);
            
            // Show success message
            showToast('✅ Payment confirmed! Your subscription is now active.', 'success');
          } else if (result.status === 'processing' || result.status === 'requires_action') {
            showToast('⏳ Payment is still processing. Please wait...', 'warning');
            // Refresh data anyway in case it updates
            await fetchData();
          } else if (result.status === 'cancelled') {
            // Payment was cancelled
            showToast('Payment was cancelled. Please try again.', 'error');
            window.history.replaceState({}, document.title, window.location.pathname);
            resetPayment(); // Clear the payment form
          } else if (result.status === 'failed' || !result.success) {
            // Payment failed
            const errorMsg = result.message || 'Payment failed with the card. Please check your card details and try again.';
            showToast(`${errorMsg}`, 'error');
            window.history.replaceState({}, document.title, window.location.pathname);
            resetPayment(); // Clear the payment form
          } else {
            const errorMsg = result.message || 'Payment confirmation failed';
            console.error('Payment confirmation error:', errorMsg);
            showToast(`${errorMsg}. Please try again.`, 'error');
            resetPayment(); // Clear the payment form on any failure
          }
        } catch (error) {
          console.error('Error checking payment after redirect:', error);
          showToast(`Payment verification failed: ${error.message}. Please try again.`, 'error');
          resetPayment(); // Clear the payment form on error
        }
      }
    };
    
    checkPendingPayment();
  }, []);

  const fetchData = async () => {
    try {
      setLoading(true);
      
      // First, check and handle expired subscriptions
      const token = localStorage.getItem('token');
      if (token) {
        try {
          await axios.post(`${API_BASE_URL}/check-subscription-expiry.php`, {}, {
            headers: {
              'Authorization': `Bearer ${token}`
            }
          });
        } catch (err) {
          console.error('Error checking subscription expiry:', err);
          // Don't fail the whole page if this call fails
        }
      }
      
      const [productsRes, statusRes] = await Promise.all([
        paymentService.getProducts(),
        paymentService.getSubscriptionStatus()
      ]);

      if (productsRes.success) {
        setProducts(productsRes.products || []);
      }

      if (statusRes.success) {
        setSubscriptionStatus(statusRes);
      }
    } catch (error) {
      console.error('Error fetching data:', error);
      showToast('Failed to load subscription data', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectProduct = async (product) => {
    try {
      // Get current tier from subscription status
      // Map backend tier to our tier names
      let currentTierName = 'Free';
      if (subscriptionStatus?.subscriptionStatus?.tier) {
        const tier = subscriptionStatus.subscriptionStatus.tier.toLowerCase();
        // Map database tiers to our tier names
        if (tier === 'pro') currentTierName = 'Pro';
        else if (tier === 'premium') currentTierName = 'Premium';
        else if (tier === 'free' || tier === null) currentTierName = 'Free';
      }
      
      const currentTierLevel = getTierLevel(currentTierName);
      
      // Get selected tier from product using unlockTier
      const selectedTierName = getTierFromProduct(product);
      const selectedTierLevel = getTierLevel(selectedTierName);

      // Check if trying to downgrade
      if (selectedTierLevel < currentTierLevel) {
        showToast(`Cannot downgrade from ${currentTierName} to ${selectedTierName}. Downgrades are available next month.`, 'warning');
        return;
      }

      // Check if same tier
      if (selectedTierLevel === currentTierLevel) {
        showToast(`You already have the ${currentTierName} plan.`, 'info');
        return;
      }

      setPaymentError(null);
      setPaymentSuccess(false);
      setSelectedProduct(product);
      setShowPaymentMethods(true);
      setPaymentMethod('card'); // Reset to card payment
      
      // Auto-create card payment when plan is selected
      try {
        const result = await paymentService.createPayment(
          product.productID,
          'card',
          'stripe'
        );

        if (result.success) {
          setPaymentData({
            paymentID: result.paymentID,
            clientSecret: result.clientSecret,
            currency: result.currency
          });
          setPublishableKey(result.publishableKey);
        } else {
          showToast(result.error || 'Failed to create payment', 'error');
        }
      } catch (error) {
        console.error('Error creating card payment:', error);
        showToast('Failed to initialize payment', 'error');
      }
    } catch (error) {
      console.error('Error selecting plan:', error);
      showToast('Failed to select plan', 'error');
    }
  };

  // Create/update payment when payment method is changed
  const handlePaymentMethodSelected = async (selectedMethod) => {
    try {
      setPaymentMethod(selectedMethod);
      
      if (!selectedProduct) {
        showToast('Please select a product first', 'error');
        return;
      }

      // Determine wallet type for eWallet payments
      let walletType = selectedWallet || 'grab'; // default to grab if not set

      // Create a NEW payment with the correct payment method
      // (need new PaymentIntent because currency might change)
      const result = await paymentService.createPayment(
        selectedProduct.productID,
        selectedMethod === 'ewallet' ? 'ewallet' : 'card',
        'stripe',
        selectedMethod === 'ewallet' ? walletType : undefined
      );

      if (result.success) {
        setPaymentData({
          paymentID: result.paymentID,
          clientSecret: result.clientSecret,
          currency: result.currency
        });
        setPublishableKey(result.publishableKey);
      } else {
        showToast(result.error || 'Failed to create payment', 'error');
      }
    } catch (error) {
      console.error('Error creating payment:', error);
      showToast(error.response?.data?.error || 'Failed to initialize payment', 'error');
    }
  };

  const handlePaymentSuccess = async (result) => {
    try {
      // Payment is already confirmed in the form component
      // Just update UI and refresh data
      setPaymentSuccess(true);
      showToast('Payment successful! Your subscription is now active.', 'success');
      
      setPaymentData(null);
      setSelectedProduct(null);
      setShowPaymentMethods(false);
      
      // Refresh subscription status
      setTimeout(() => {
        fetchData();
      }, 2000);
    } catch (error) {
      console.error('Error in handlePaymentSuccess:', error);
      showToast('Payment submitted. Please check Payment History for status.', 'warning');
      // Still refresh data
      setTimeout(() => {
        fetchData();
      }, 2000);
    }
  };

  const handlePaymentError = (error) => {
    setPaymentError(error);
    showToast(error || 'Payment failed', 'error');
  };

  const resetPayment = () => {
    setSelectedProduct(null);
    setPaymentData(null);
    setPaymentError(null);
    setPaymentSuccess(false);
    setShowPaymentMethods(false);
    setPaymentMethod('card');
  };

  const formatCurrency = (amount, currencyCode = 'myr') => {
    const currencyFormats = {
      'myr': { locale: 'ms-MY', currency: 'MYR' },
      'cny': { locale: 'zh-CN', currency: 'CNY' },
      'usd': { locale: 'en-US', currency: 'USD' }
    };

    const format = currencyFormats[currencyCode] || currencyFormats['myr'];
    return new Intl.NumberFormat(format.locale, {
      style: 'currency',
      currency: format.currency
    }).format(amount);
  };

  // Get currency code based on payment method
  const getCurrencyForPayment = () => {
    // Both card and ewallet now use MYR
    return 'myr';
  };

  // Convert amount based on payment method
  const getConvertedPrice = () => {
    if (!selectedProduct) return 0;
    const price = parseFloat(selectedProduct.price);
    // No conversion needed - all payments in MYR
    return price.toFixed(2);
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'N/A';
    // Use Malaysia timezone (Asia/Kuala_Lumpur, UTC+8)
    return new Date(dateString).toLocaleDateString('en-MY', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      timeZone: 'Asia/Kuala_Lumpur'
    });
  };

  // Filter products based on subscription tier
  const getFilteredProducts = (productList, currentTier) => {
    if (!productList) return [];
    
    // Show all products regardless of current tier
    // The PlanSelector component will handle showing the correct badges and button states
    return productList;
  };

  if (loading) {
    return (
      <div className="subscription-container">
        <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
        <div className="main-content">
          <UserTopBar 
          title="Subscription" 
          user={JSON.parse(localStorage.getItem('user') || '{}')} 
          onLogout={onLogout} 
        />
          <div className="subscription-content">
            <div className="loading-state">
              <div className="spinner"></div>
              <p>Loading subscription information...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="subscription-container">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
      <div className="main-content">
        <UserTopBar 
          title="Subscription" 
          user={JSON.parse(localStorage.getItem('user') || '{}')} 
          onLogout={onLogout} 
        />
        <div className="subscription-content">
          {/* Header */}
          <div className="subscription-header">
            <h1>
              <Crown className="icon" />
              Upgrade Your Plan
            </h1>
            <p>Get premium access and unlock all features</p>
          </div>

          {/* Current Subscription Status */}
          {subscriptionStatus && (
            <div className="subscription-status-card">
              <div className="status-badge">
                {subscriptionStatus?.subscriptionStatus?.tier === 'pro' ? (
                  <>
                    <CheckCircle size={20} />
                    Pro Active
                  </>
                ) : subscriptionStatus?.subscriptionStatus?.tier === 'premium' ? (
                  <>
                    <CheckCircle size={20} />
                    Premium Active
                  </>
                ) : (
                  <>
                    <Lock size={20} />
                    Free Account
                  </>
                )}
              </div>
              {subscriptionStatus.subscriptionStatus && (
                <div className="status-details">
                  {subscriptionStatus.subscriptionStatus.tier && (
                    <div className="status-row">
                      <span className="label">Current Tier:</span>
                      <span className="value">
                        {(() => {
                          const tier = subscriptionStatus.subscriptionStatus.tier.toLowerCase();
                          if (tier === 'pro') return 'Pro';
                          if (tier === 'premium') return 'Premium';
                          return 'Free';
                        })()}
                      </span>
                    </div>
                  )}
                  {subscriptionStatus.subscriptionStatus.expiresAt && (
                    <div className="status-row">
                      <span className="label">Expires:</span>
                      <span className="value">{formatDate(subscriptionStatus.subscriptionStatus.expiresAt)}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Payment Success Message */}
          {paymentSuccess && (
            <div className="success-message">
              <CheckCircle size={24} />
              <div>
                <h3>Payment Successful!</h3>
                <p>Your subscription has been activated successfully.</p>
              </div>
              <button onClick={resetPayment} className="close-btn">×</button>
            </div>
          )}

          {/* Payment Error Message */}
          {paymentError && (
            <div className="error-message">
              <XCircle size={24} />
              <div>
                <h3>Payment Failed</h3>
                <p>{paymentError}</p>
              </div>
              <button onClick={() => setPaymentError(null)} className="close-btn">×</button>
            </div>
          )}

          {/* Plan Selection - Only show if no plan selected */}
          {!selectedProduct && (
            <PlanSelector 
              products={getFilteredProducts(products, subscriptionStatus?.subscriptionStatus?.tier)} 
              onSelectPlan={handleSelectProduct}
              selectedPlan={selectedProduct}
              currentTier={subscriptionStatus?.subscriptionStatus?.tier}
            />
          )}

          {/* Payment Methods & Form */}
          {selectedProduct && showPaymentMethods && (
            <div className="checkout-container">
              <div className="checkout-header">
                <button onClick={resetPayment} className="back-btn">
                  ← Change Plan
                </button>
              </div>

              {/* Order Summary - Left Side */}
              <div className="checkout-grid">
                <div className="order-summary-card">
                  <h3>Order Summary</h3>
                  
                  {(() => {
                    const selectedTierName = getTierFromProduct(selectedProduct);
                    
                    // Map backend tier to our tier names
                    let currentTierName = 'Free';
                    if (subscriptionStatus?.subscriptionStatus?.tier) {
                      const tier = subscriptionStatus.subscriptionStatus.tier.toLowerCase();
                      // Map database tiers to our tier names
                      if (tier === 'pro') currentTierName = 'Pro';
                      else if (tier === 'premium') currentTierName = 'Premium';
                      else if (tier === 'free' || tier === null) currentTierName = 'Free';
                    }
                    
                    const isUpgrade = getTierLevel(selectedTierName) > getTierLevel(currentTierName);
                    const upgradeCost = isUpgrade ? calculateUpgradeCost(currentTierName, selectedTierName) : 0;

                    return (
                      <>
                        <div className="order-item">
                          <div className="item-details">
                            <h4>{selectedProduct.productName}</h4>
                            {selectedProduct.durationDays && (
                              <p className="item-desc">{selectedProduct.durationDays} days access</p>
                            )}
                          </div>
                          <span className="item-price">
                            {formatCurrency(getConvertedPrice(), getCurrencyForPayment())}
                          </span>
                        </div>

                        {/* Price Display */}
                        <div className="upgrade-breakdown">
                          <div className="breakdown-row">
                            <span className="breakdown-label">Price:</span>
                            <span className="breakdown-value">
                              {formatCurrency(selectedProduct.price, getCurrencyForPayment())}
                            </span>
                          </div>
                        </div>

                        <div className="order-divider"></div>

                        <div className="order-total">
                          <span className="total-label">Total</span>
                          <span className="total-amount">
                            {formatCurrency(getConvertedPrice(), getCurrencyForPayment())}
                          </span>
                        </div>

                        <div className="order-footer">
                          <Smartphone size={16} />
                          <span>Secure payment with Stripe</span>
                        </div>
                      </>
                    );
                  })()}
                </div>

                {/* Plan Details After Success */}
                {paymentSuccess && (
                  <div className="plan-success-info">
                    <h4>✓ Your plan has been activated!</h4>
                    <p>Starts today and expires in {selectedProduct.durationDays || 30} days</p>
                  </div>
                )}                {/* Payment Section - Right Side */}
                <div className="payment-form-card">
                  {/* Payment Method Selection */}
                  <PaymentMethodSelector 
                    product={selectedProduct}
                    selectedMethod={paymentMethod}
                    onSelectMethod={handlePaymentMethodSelected}
                  />

                  {/* Stripe Card Payment */}
                  {paymentMethod === 'card' && paymentData && publishableKey && (
                    <Elements stripe={getStripe(publishableKey)}>
                      <StripeCheckoutForm
                        product={selectedProduct}
                        paymentID={paymentData.paymentID}
                        clientSecret={paymentData.clientSecret}
                        publishableKey={publishableKey}
                        onSuccess={handlePaymentSuccess}
                        onError={handlePaymentError}
                      />
                    </Elements>
                  )}

                  {/* Stripe E-Wallet Payment */}
                  {paymentMethod === 'ewallet' && paymentData && publishableKey && (
                    <Elements stripe={getStripe(publishableKey)}>
                      <StripeEwalletFormWrapper
                        product={selectedProduct}
                        paymentID={paymentData.paymentID}
                        clientSecret={paymentData.clientSecret}
                        onSuccess={handlePaymentSuccess}
                        onError={handlePaymentError}
                        selectedWallet={selectedWallet}
                        onWalletChange={setSelectedWallet}
                      />
                    </Elements>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Toast Notification */}
          {toast.show && (
            <div className={`toast-notification toast-${toast.type}`}>
              {toast.message}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Subscription;

