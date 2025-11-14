<?php
// Start output buffering to catch any accidental output
ob_start();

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
    ob_end_clean();
    exit();
}

// Clear any buffered output before processing
ob_end_clean();
ob_start();

require_once '../config.php';
require_once '../jwt.php';
require_once '../services/stripe-service.php';
require_once '../services/mail-service.php';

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

$paymentID = $data['paymentID'] ?? '';
$paymentIntentID = $data['paymentIntentID'] ?? ''; // For Stripe

if (empty($paymentID) || empty($paymentIntentID)) {
    sendError('paymentID and paymentIntentID are required');
}

$conn = getDBConnection();

try {
    // Query Stripe to get payment details
    $stripeService = new StripePaymentService();
    $paymentIntent = $stripeService->getPaymentIntent($paymentIntentID);
    
    if (!$paymentIntent) {
        sendError('Payment intent not found on Stripe', 404);
    }
    
    // If status is requires_payment_method on first check, retry once more
    if ($paymentIntent->status === 'requires_payment_method') {
        error_log('First check showed requires_payment_method, retrying in 2 seconds...');
        sleep(2);
        $paymentIntent = $stripeService->getPaymentIntent($paymentIntentID);
    }
    
    // Extract metadata from PaymentIntent
    $metadata = $paymentIntent->metadata;
    $userID_from_stripe = $metadata['userID'] ?? '';
    $productID = $metadata['productID'] ?? '';
    $paymentMethod = $metadata['paymentMethod'] ?? '';
    $walletType = $metadata['walletType'] ?? null;
    $originalAmount = $metadata['originalAmount'] ?? '';
    $originalCurrency = $metadata['originalCurrency'] ?? 'myr';
    
    // Verify userID matches
    if ($userID_from_stripe !== $userID) {
        sendError('User ID mismatch', 403);
    }
    
    if (empty($productID)) {
        sendError('Product ID missing from payment intent', 400);
    }
    
    // Get product details for currency
    $stmt = $conn->prepare('SELECT * FROM products WHERE productID = ? AND isActive = 1');
    $stmt->bind_param('s', $productID);
    $stmt->execute();
    $result = $stmt->get_result();
    
    if ($result->num_rows === 0) {
        sendError('Product not found', 404);
    }
    
    $product = $result->fetch_assoc();
    $stmt->close();
    
    $amount = $paymentIntent->amount / 100; // Stripe stores in cents
    $currency = $paymentIntent->currency;
    
    // Handle payment confirmation - save both completed AND failed payments
    if ($paymentIntent->status === 'succeeded') {
        $status = 'completed';
        $paymentGateway = 'stripe';
        
        // Check if payment record already exists
        $checkStmt = $conn->prepare('SELECT paymentID FROM payments WHERE paymentID = ?');
        $checkStmt->bind_param('s', $paymentID);
        $checkStmt->execute();
        $checkResult = $checkStmt->get_result();
        $paymentExists = $checkResult->num_rows > 0;
        $checkStmt->close();
        
        if ($paymentExists) {
            // Update existing payment record
            $stmt = $conn->prepare('UPDATE payments SET status = ?, transactionID = ?, updatedAt = NOW() WHERE paymentID = ?');
            $stmt->bind_param('sss', $status, $paymentIntentID, $paymentID);
        } else {
            // Insert new payment record
            $stmt = $conn->prepare('INSERT INTO payments (paymentID, userID, productID, amount, currency, paymentMethod, paymentGateway, walletType, status, transactionID, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())');
            $stmt->bind_param('sssdssssss', $paymentID, $userID, $productID, $amount, $currency, $paymentMethod, $paymentGateway, $walletType, $status, $paymentIntentID);
        }
        
        if (!$stmt->execute()) {
            sendError('Failed to save payment record: ' . $stmt->error, 500);
        }
        $stmt->close();
        
        // Activate subscription
        activateUserSubscription($conn, $userID, $productID);
        
        // Get user email for sending confirmation
        $userStmt = $conn->prepare('SELECT email, name FROM users WHERE userID = ?');
        $userStmt->bind_param('s', $userID);
        $userStmt->execute();
        $userResult = $userStmt->get_result();
        if ($userResult->num_rows > 0) {
            $user = $userResult->fetch_assoc();
            // Send payment confirmation email with PDF receipt attachment
            try {
                $mailService = new MailService();
                
                // Prepare payment data for PDF receipt (same format as PaymentHistory)
                $paymentDataForReceipt = [
                    'paymentID' => $paymentID,
                    'productName' => $product['productName'],
                    'amount' => $amount,
                    'currency' => $currency,
                    'paymentMethod' => $paymentMethod,
                    'status' => 'completed',
                    'createdAt' => date('Y-m-d H:i:s'),
                    'unlockTier' => $product['unlockTier'] ?? null
                ];
                
                // Send with PDF receipt attachment
                $mailService->sendPaymentConfirmation(
                    $user['email'],
                    $user['name'],
                    $product['productName'],
                    $amount,
                    $currency,
                    $paymentIntentID,
                    $paymentMethod,
                    $paymentDataForReceipt,
                    $user
                );
                error_log('Payment confirmation email sent to: ' . $user['email']);
            } catch (Exception $e) {
                error_log('Email send error: ' . $e->getMessage());
                // Don't fail the payment if email fails
            }
        }
        $userStmt->close();
        
        sendResponse([
            'success' => true,
            'message' => 'Payment completed successfully',
            'status' => 'completed',
            'paymentID' => $paymentID
        ]);
    } else if ($paymentIntent->status === 'requires_payment_method' || $paymentIntent->status === 'processing') {
        // Payment failed or is still processing - SAVE as failed
        $status = 'failed';
        $paymentGateway = 'stripe';
        
        // Check if payment record already exists
        $checkStmt = $conn->prepare('SELECT paymentID FROM payments WHERE paymentID = ?');
        $checkStmt->bind_param('s', $paymentID);
        $checkStmt->execute();
        $checkResult = $checkStmt->get_result();
        $paymentExists = $checkResult->num_rows > 0;
        $checkStmt->close();
        
        if ($paymentExists) {
            // Update existing payment record
            $stmt = $conn->prepare('UPDATE payments SET status = ?, transactionID = ?, updatedAt = NOW() WHERE paymentID = ?');
            $stmt->bind_param('sss', $status, $paymentIntentID, $paymentID);
        } else {
            // Insert new failed payment record
            $stmt = $conn->prepare('INSERT INTO payments (paymentID, userID, productID, amount, currency, paymentMethod, paymentGateway, walletType, status, transactionID, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())');
            $stmt->bind_param('sssdssssss', $paymentID, $userID, $productID, $amount, $currency, $paymentMethod, $paymentGateway, $walletType, $status, $paymentIntentID);
        }
        
        if (!$stmt->execute()) {
            error_log('Failed to save failed payment record: ' . $stmt->error);
        }
        $stmt->close();
        
        sendResponse([
            'success' => false,
            'message' => 'Payment failed',
            'status' => 'failed',
            'paymentID' => $paymentID
        ], 200);
    } else if ($paymentIntent->status === 'requires_action') {
        // Still requires action - don't save yet
        sendResponse([
            'success' => true,
            'message' => 'Payment requires additional action',
            'status' => $paymentIntent->status,
            'paymentID' => $paymentID
        ], 200);
    } else {
        sendError('Payment failed. Status: ' . $paymentIntent->status, 400);
    }
    
} catch (Exception $e) {
    error_log('Confirm payment error: ' . $e->getMessage());
    sendError('Payment confirmation failed: ' . $e->getMessage(), 500);
}

$conn->close();

// Ensure all output is sent and clean up
ob_end_flush();

function activateUserSubscription($conn, $userID, $productID) {
    // Get product details
    $stmt = $conn->prepare('SELECT unlockTier, durationDays FROM products WHERE productID = ?');
    $stmt->bind_param('s', $productID);
    $stmt->execute();
    $result = $stmt->get_result();
    $product = $result->fetch_assoc();
    $stmt->close();
    
    if (!$product) {
        return;
    }
    
    $tier = $product['unlockTier'];
    $durationDays = $product['durationDays'];
    
    // Calculate end date in Malaysia timezone (UTC+8)
    $endDate = null;
    if ($durationDays) {
        $now = new DateTime('now', new DateTimeZone('Asia/Kuala_Lumpur'));
        $now->add(new DateInterval('P' . $durationDays . 'D'));
        $endDate = $now->format('Y-m-d H:i:s');
    }
    
    // Update user subscription
    $stmt = $conn->prepare('UPDATE users SET subscriptionTier = ?, subscriptionEndsAt = ? WHERE userID = ?');
    $stmt->bind_param('sss', $tier, $endDate, $userID);
    $stmt->execute();
    $stmt->close();
}

