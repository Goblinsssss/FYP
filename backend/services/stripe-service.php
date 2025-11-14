<?php

/**
 * Stripe Payment Service Class
 * Handles all Stripe-related payment operations
 */
class StripePaymentService {
    
    private $stripeApiKey;
    private $stripePublishableKey;
    private $stripeWebhookSecret;
    
    public function __construct() {
        require_once __DIR__ . '/../config.php';
        require_once __DIR__ . '/../vendor/autoload.php';
        
        $this->stripeApiKey = STRIPE_SECRET_KEY;
        $this->stripePublishableKey = STRIPE_PUBLISHABLE_KEY;
        $this->stripeWebhookSecret = STRIPE_WEBHOOK_SECRET;
        
        \Stripe\Stripe::setApiKey($this->stripeApiKey);
    }
    
    /**
     * Create a Payment Intent for Stripe
     * 
     * @param float $amount - Amount in dollars
     * @param string $currency - Currency code (default: usd)
     * @param array $metadata - Additional metadata to attach
     * @return \Stripe\PaymentIntent
     * @throws \Exception
     */
    public function createPaymentIntent($amount, $currency = 'usd', $metadata = []) {
        try {
            // Determine which payment methods are supported for this currency
            $paymentMethods = $this->getSupportedPaymentMethods($currency);
            
            $paymentIntent = \Stripe\PaymentIntent::create([
                'amount' => $this->convertToSmallestUnit($amount),
                'currency' => $currency,
                'payment_method_types' => $paymentMethods,
                'metadata' => $metadata
            ]);
            
            return $paymentIntent;
        } catch (\Stripe\Exception\ApiErrorException $e) {
            throw new \Exception('Stripe API Error: ' . $e->getMessage());
        }
    }
    
    /**
     * Get supported payment methods for a given currency
     * 
     * @param string $currency
     * @return array
     */
    private function getSupportedPaymentMethods($currency) {
        // Simplified: Only Card and GrabPay
        $currencyMethods = [
            'usd' => ['card'],              // Card only for USD
            'myr' => ['card', 'grabpay'],   // Card and GrabPay for MYR
        ];
        
        // Return supported methods for currency, default to card only if currency not mapped
        return $currencyMethods[$currency] ?? ['card'];
    }
    
    /**
     * Retrieve a Payment Intent by ID
     * 
     * @param string $paymentIntentId
     * @return \Stripe\PaymentIntent
     * @throws \Exception
     */
    public function getPaymentIntent($paymentIntentId) {
        try {
            return \Stripe\PaymentIntent::retrieve($paymentIntentId);
        } catch (\Stripe\Exception\ApiErrorException $e) {
            throw new \Exception('Error retrieving payment intent: ' . $e->getMessage());
        }
    }
    
    /**
     * Cancel a Payment Intent
     * 
     * @param string $paymentIntentId
     * @return \Stripe\PaymentIntent
     * @throws \Exception
     */
    public function cancelPaymentIntent($paymentIntentId) {
        try {
            return \Stripe\PaymentIntent::retrieve($paymentIntentId)->cancel();
        } catch (\Stripe\Exception\ApiErrorException $e) {
            throw new \Exception('Error canceling payment intent: ' . $e->getMessage());
        }
    }
    
    /**
     * Refund a Payment
     * 
     * @param string $paymentIntentId
     * @param int $amount - Optional: Amount to refund in smallest currency unit
     * @return \Stripe\Refund
     * @throws \Exception
     */
    public function refundPayment($paymentIntentId, $amount = null) {
        try {
            $refundParams = [
                'payment_intent' => $paymentIntentId
            ];
            
            if ($amount !== null) {
                $refundParams['amount'] = $amount;
            }
            
            return \Stripe\Refund::create($refundParams);
        } catch (\Stripe\Exception\ApiErrorException $e) {
            throw new \Exception('Error processing refund: ' . $e->getMessage());
        }
    }
    
    /**
     * Construct and verify webhook event
     * 
     * @param string $payload - Raw request body
     * @param string $sigHeader - Stripe signature header
     * @return \Stripe\Event
     * @throws \Exception
     */
    public function constructWebhookEvent($payload, $sigHeader) {
        try {
            $event = \Stripe\Webhook::constructEvent(
                $payload,
                $sigHeader,
                $this->stripeWebhookSecret
            );
            return $event;
        } catch (\Stripe\Exception\UnexpectedValueException $e) {
            throw new \Exception('Invalid payload: ' . $e->getMessage());
        } catch (\Stripe\Exception\SignatureVerificationException $e) {
            throw new \Exception('Invalid signature: ' . $e->getMessage());
        }
    }
    
    /**
     * Handle payment_intent.succeeded event
     * 
     * @param array $paymentIntent
     * @return array - Status and data
     */
    public function handlePaymentSucceeded($paymentIntent) {
        return [
            'status' => 'succeeded',
            'paymentIntentId' => $paymentIntent['id'],
            'metadata' => $paymentIntent['metadata'] ?? [],
            'amount' => $paymentIntent['amount'],
            'currency' => $paymentIntent['currency']
        ];
    }
    
    /**
     * Handle payment_intent.payment_failed event
     * 
     * @param array $paymentIntent
     * @return array - Status and data
     */
    public function handlePaymentFailed($paymentIntent) {
        return [
            'status' => 'failed',
            'paymentIntentId' => $paymentIntent['id'],
            'metadata' => $paymentIntent['metadata'] ?? [],
            'lastError' => $paymentIntent['last_payment_error'] ?? null
        ];
    }
    
    /**
     * Create a Stripe Customer
     * 
     * @param string $email
     * @param string $name
     * @param array $metadata
     * @return \Stripe\Customer
     * @throws \Exception
     */
    public function createCustomer($email, $name, $metadata = []) {
        try {
            return \Stripe\Customer::create([
                'email' => $email,
                'name' => $name,
                'metadata' => $metadata
            ]);
        } catch (\Stripe\Exception\ApiErrorException $e) {
            throw new \Exception('Error creating customer: ' . $e->getMessage());
        }
    }
    
    /**
     * Retrieve a Stripe Customer
     * 
     * @param string $customerId
     * @return \Stripe\Customer
     * @throws \Exception
     */
    public function getCustomer($customerId) {
        try {
            return \Stripe\Customer::retrieve($customerId);
        } catch (\Stripe\Exception\ApiErrorException $e) {
            throw new \Exception('Error retrieving customer: ' . $e->getMessage());
        }
    }
    
    /**
     * Get the publishable key for frontend
     * 
     * @return string
     */
    public function getPublishableKey() {
        return $this->stripePublishableKey;
    }
    
    /**
     * Convert amount to smallest currency unit (cents for USD)
     * 
     * @param float $amount
     * @return int
     */
    private function convertToSmallestUnit($amount) {
        return (int)round($amount * 100);
    }
    
    /**
     * Convert from smallest currency unit back to dollars
     * 
     * @param int $amount
     * @return float
     */
    public function convertFromSmallestUnit($amount) {
        return $amount / 100;
    }
}

