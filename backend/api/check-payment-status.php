<?php
/**
 * Check Payment Status
 * 
 * For eWallet payments, Stripe doesn't immediately process them.
 * This endpoint checks the actual Stripe payment intent status and updates DB if needed.
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';
require_once '../jwt.php';
require_once '../services/stripe-service.php';

// Verify JWT token
$authHeader = null;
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
$paymentID = $data['paymentID'] ?? '';

if (empty($paymentID)) {
    sendError('paymentID is required');
}

$conn = getDBConnection();

// Get payment details
$stmt = $conn->prepare('SELECT * FROM payments WHERE paymentID = ? AND userID = ?');
$stmt->bind_param('ss', $paymentID, $userID);
$stmt->execute();
$result = $stmt->get_result();

if ($result->num_rows === 0) {
    sendError('Payment not found', 404);
}

$payment = $result->fetch_assoc();
$stmt->close();

// If payment is already completed or failed, return current status
if (in_array($payment['status'], ['completed', 'failed', 'cancelled'])) {
    sendResponse([
        'success' => true,
        'status' => $payment['status'],
        'message' => 'Payment status: ' . $payment['status']
    ]);
    $conn->close();
    exit;
}

// For pending payments, check Stripe payment intent status
if ($payment['paymentGateway'] === 'stripe' && !empty($payment['transactionID'])) {
    try {
        $stripeService = new StripePaymentService();
        $paymentIntent = $stripeService->getPaymentIntent($payment['transactionID']);
        
        error_log('Payment Intent Status: ' . $paymentIntent->status . ' for ' . $paymentID);
        
        // Update payment status if it's changed
        if ($paymentIntent->status === 'succeeded') {
            $stmt = $conn->prepare('UPDATE payments SET status = ? WHERE paymentID = ?');
            $newStatus = 'completed';
            $stmt->bind_param('ss', $newStatus, $paymentID);
            $stmt->execute();
            $stmt->close();
            
            // Activate subscription
            $stmt = $conn->prepare('SELECT unlockTier, durationDays FROM products WHERE productID = ?');
            $stmt->bind_param('s', $payment['productID']);
            $stmt->execute();
            $productResult = $stmt->get_result();
            $product = $productResult->fetch_assoc();
            $stmt->close();
            
            if ($product) {
                $tier = $product['unlockTier'];
                $durationDays = $product['durationDays'];
                $endDate = null;
                if ($durationDays) {
                    $endDate = date('Y-m-d H:i:s', strtotime("+{$durationDays} days"));
                }
                
                $stmt = $conn->prepare('UPDATE users SET subscriptionTier = ?, subscriptionEndsAt = ? WHERE userID = ?');
                $stmt->bind_param('sss', $tier, $endDate, $userID);
                $stmt->execute();
                $stmt->close();
            }
            
            sendResponse([
                'success' => true,
                'status' => 'completed',
                'message' => 'Payment confirmed and subscription activated!',
                'updated' => true
            ]);
        } elseif ($paymentIntent->status === 'payment_processing') {
            sendResponse([
                'success' => true,
                'status' => 'processing',
                'message' => 'Payment is being processed. Please wait...'
            ]);
        } elseif ($paymentIntent->status === 'requires_payment_method') {
            sendResponse([
                'success' => true,
                'status' => 'requires_auth',
                'message' => 'Payment requires authorization. Please complete the payment in your eWallet app.'
            ]);
        } elseif ($paymentIntent->status === 'canceled') {
            $stmt = $conn->prepare('UPDATE payments SET status = ? WHERE paymentID = ?');
            $newStatus = 'cancelled';
            $stmt->bind_param('ss', $newStatus, $paymentID);
            $stmt->execute();
            $stmt->close();
            
            sendResponse([
                'success' => false,
                'status' => 'cancelled',
                'message' => 'Payment was cancelled',
                'updated' => true
            ]);
        } else {
            sendResponse([
                'success' => true,
                'status' => $paymentIntent->status,
                'message' => 'Payment status: ' . $paymentIntent->status
            ]);
        }
        
    } catch (Exception $e) {
        error_log('Stripe error: ' . $e->getMessage());
        sendError('Failed to check payment status: ' . $e->getMessage(), 500);
    }
}

$conn->close();
?>
