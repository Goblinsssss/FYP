<?php
/**
 * Process eWallet Payment via Stripe
 * 
 * This endpoint handles Stripe eWallet payment processing for:
 * - GrabPay
 * - FPX (Malaysia)
 * - PayNow (Singapore)
 * etc.
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';
require_once '../vendor/autoload.php';

// Get POST data
$data = json_decode(file_get_contents('php://input'), true);

error_log('eWallet Payment Request: ' . json_encode($data));

$paymentID = $data['paymentID'] ?? null;
$amount = $data['amount'] ?? 0;
$walletType = $data['walletType'] ?? 'grab';
$clientSecret = $data['clientSecret'] ?? null;

// Validate required fields
if (!$paymentID || !$amount || !$clientSecret) {
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Missing required fields: paymentID, amount, clientSecret'
    ]);
    exit;
}

try {
    \Stripe\Stripe::setApiKey(STRIPE_SECRET_KEY);

    // Determine correct currency for the eWallet method
    $currency = getWalletCurrency($walletType);
    $paymentMethodType = mapWalletToStripe($walletType);

    // Extract PaymentIntent ID from clientSecret
    $secretParts = explode('_secret_', $clientSecret);
    $paymentIntentId = $secretParts[0] ?? null;

    if (!$paymentIntentId) {
        throw new \Exception('Invalid clientSecret format');
    }

    // Retrieve the original payment intent
    $paymentIntent = \Stripe\PaymentIntent::retrieve($paymentIntentId);

    if (!$paymentIntent) {
        throw new \Exception('Payment intent not found');
    }

    // CRITICAL: Cancel the old intent if it has wrong currency, create new one with correct currency
    if (strtolower($paymentIntent->currency) !== strtolower($currency)) {
        error_log("Currency mismatch detected - Original: {$paymentIntent->currency}, Required: {$currency}");
        
        // Cancel the old payment intent
        try {
            \Stripe\PaymentIntent::update($paymentIntentId, [
                'cancellation_reason' => 'requested'
            ]);
            \Stripe\PaymentIntent::retrieve($paymentIntentId)->cancel();
        } catch (\Exception $e) {
            error_log('Warning: Could not cancel old intent: ' . $e->getMessage());
        }

        // Create a NEW payment intent with the correct currency
        $newPaymentIntent = \Stripe\PaymentIntent::create([
            'amount' => round($amount * 100), // Convert to cents
            'currency' => strtolower($currency),
            'payment_method_types' => [$paymentMethodType],
            'metadata' => [
                'paymentID' => $paymentID,
                'walletType' => $walletType,
                'originalPaymentIntentId' => $paymentIntentId
            ]
        ]);

        $paymentIntentId = $newPaymentIntent->id;
        $clientSecret = $newPaymentIntent->client_secret;

        error_log("New payment intent created - PaymentID: $paymentID, IntentID: $paymentIntentId, Currency: $currency");
    } else {
        // Currency matches, just update the payment method type
        $updatedIntent = \Stripe\PaymentIntent::update($paymentIntentId, [
            'payment_method_types' => [$paymentMethodType]
        ]);
    }

    http_response_code(200);
    echo json_encode([
        'success' => true,
        'clientSecret' => $clientSecret,
        'paymentIntentId' => $paymentIntentId,
        'redirectUrl' => 'http://localhost:5173/payment-status?orderid=' . urlencode($paymentID),
        'walletType' => $walletType,
        'amount' => $amount,
        'currency' => $currency
    ]);

} catch (\Stripe\Exception\ApiErrorException $e) {
    error_log('Stripe API Error: ' . $e->getMessage());
    http_response_code(400);
    echo json_encode([
        'success' => false,
        'error' => 'Stripe Error: ' . $e->getMessage()
    ]);
} catch (\Exception $e) {
    error_log('Error: ' . $e->getMessage());
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage()
    ]);
}

/**
 * Map eWallet type to Stripe payment method
 * 
 * Supported methods based on Stripe account configuration:
 * - grab → grabpay
 * - alipay → alipay
 * - link → link
 */
function mapWalletToStripe($walletType) {
    $mapping = [
        'grab' => 'grabpay',
        'alipay' => 'alipay',
        'link' => 'link'
    ];
    
    return $mapping[$walletType] ?? 'grabpay';
}

/**
 * Get the required currency for each eWallet type
 */
function getWalletCurrency($walletType) {
    $currencyMap = [
        'grab' => 'myr',    // GrabPay uses MYR
        'alipay' => 'cny',  // Alipay uses CNY
        'link' => 'usd'     // Link uses USD
    ];
    
    return $currencyMap[$walletType] ?? 'myr';
}
?>
