<?php
error_reporting(E_ALL);
ini_set('display_errors', 0);
ini_set('log_errors', 1);
ini_set('error_log', __DIR__ . '/../error.log');

header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');
header('Content-Type: application/json');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Load required files BEFORE try block
require_once '../config.php';
require_once '../jwt.php';
require_once '../services/stripe-service.php';

try {
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        sendError('Method not allowed', 405);
    }

// Verify JWT token
$authHeader = null;

// Try multiple ways to get Authorization header (Apache compatibility)
if (isset($_SERVER['HTTP_AUTHORIZATION'])) {
    $authHeader = $_SERVER['HTTP_AUTHORIZATION'];
} elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
    $authHeader = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
} elseif (function_exists('getallheaders')) {
    $headers = getallheaders();
    if (isset($headers['Authorization'])) {
        $authHeader = $headers['Authorization'];
    }
}

if (!$authHeader) {
    sendError('Authorization header missing', 401);
}

$token = str_replace('Bearer ', '', $authHeader);
$decoded = verifyJWT($token, JWT_SECRET);

if (!$decoded || !isset($decoded['id'])) {
    sendError('Invalid token', 401);
}

$userID = $decoded['id'];
$data = getJsonInput();

$productID = $data['productID'] ?? '';
$paymentMethod = $data['paymentMethod'] ?? ''; // 'card' or 'ewallet'
$walletType = $data['walletType'] ?? 'grab'; // 'grab', 'fpx', 'paynow' (for eWallet)

if (empty($productID) || empty($paymentMethod)) {
    sendError('productID and paymentMethod are required');
}

// Validate payment method
if (!in_array($paymentMethod, ['card', 'ewallet'])) {
    sendError('paymentMethod must be "card" or "ewallet"');
}

$conn = getDBConnection();

// Get product details
$stmt = $conn->prepare('SELECT * FROM products WHERE productID = ? AND isActive = 1');
$stmt->bind_param('s', $productID);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows === 0) {
    sendError('Product not found', 404);
}

$product = $result->fetch_assoc();
$stmt->close();

$amount = $product['price'];
$paymentID = generatePaymentID($conn);

// Determine currency based on payment method and wallet type BEFORE storing in DB
// All products are stored in MYR, so we use MYR for all eWallet payments
$currencyForPayment = 'myr'; // Default: all products in MYR
$convertedAmount = $amount;

if ($paymentMethod === 'card') {
    // For card payments with Stripe - use MYR directly
    $currencyForPayment = 'myr';
    $convertedAmount = $amount; // No conversion needed
} else if ($paymentMethod === 'ewallet') {
    // eWallet payments - only GrabPay in MYR
    // Simplified: only support GrabPay for now
    $currencyForPayment = 'myr'; // GrabPay accepts MYR only
    $walletType = 'grab'; // Force to GrabPay only
}

// Create payment record in database ONLY if needed for webhook tracking
// We'll create it AFTER Stripe creates the intent so we have the transactionID
// Note: amount is DECIMAL, not string

// Initialize payment with Stripe FIRST to get the transaction ID
try {
    try {
        $stripeService = new StripePaymentService();
    } catch (Exception $initError) {
        sendError('Failed to initialize Stripe service: ' . $initError->getMessage(), 500);
    }
    
    $paymentIntent = $stripeService->createPaymentIntent(
        $convertedAmount,
        $currencyForPayment,
        [
            'paymentID' => $paymentID,
            'userID' => $userID,
            'productID' => $productID,
            'paymentMethod' => $paymentMethod,
            'walletType' => $walletType,
            'originalAmount' => $amount, // Store original MYR amount
            'originalCurrency' => 'myr'
        ]
    );
    
    // DON'T SAVE TO DB YET - Only save when payment is confirmed
    // This avoids database bloat from pending payments
    // For card payments, confirmation happens immediately after confirmCardPayment()
    // For eWallet, confirmation happens when user returns from wallet app redirect
    
    sendResponse([
        'success' => true,
        'paymentID' => $paymentID,
        'clientSecret' => $paymentIntent->client_secret,
        'publishableKey' => $stripeService->getPublishableKey(),
        'gateway' => 'stripe',
        'paymentMethod' => $paymentMethod,
        'walletType' => $paymentMethod === 'ewallet' ? $walletType : null,
        'currency' => $currencyForPayment,
        'amount' => $convertedAmount,
        'originalAmount' => $amount,
        'originalCurrency' => 'myr',
        'stripePaymentIntentId' => $paymentIntent->id
    ]);
    
} catch (Exception $e) {
    sendError('Payment initialization failed: ' . $e->getMessage(), 500);
}

$conn->close();

} catch (Throwable $e) {
    http_response_code(500);
    error_log('CREATE-PAYMENT ERROR: ' . $e->getMessage() . ' at ' . $e->getFile() . ':' . $e->getLine());
    error_log('Stack trace: ' . $e->getTraceAsString());
    echo json_encode([
        'success' => false,
        'error' => 'Error: ' . $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine(),
        'trace' => $e->getTraceAsString()
    ]);
    exit();
}
?>
