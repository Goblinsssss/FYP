<?php
/**
 * Confirm eWallet Payment After User Returns from Wallet App
 * 
 * Called when user is redirected back from eWallet app
 * Uses the Stripe PaymentIntent ID to find and confirm the payment
 */

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: http://localhost:5173');
header('Access-Control-Allow-Credentials: true');
header('Access-Control-Allow-Methods: POST, GET, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

require_once '../config.php';
require_once '../jwt.php';
require_once '../services/stripe-service.php';
require_once '../services/mail-service.php';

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
$paymentIntentID = $data['paymentIntentID'] ?? ''; // Stripe PaymentIntent ID

if (empty($paymentIntentID)) {
    sendError('paymentIntentID is required');
}

$conn = getDBConnection();

// Query Stripe to get payment details from the PaymentIntent
try {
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
    $paymentID = $metadata['paymentID'] ?? '';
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
    
    if (empty($paymentID) || empty($productID)) {
        sendError('Payment or Product ID missing from payment intent', 400);
    }
    
    // Get product details
    $stmt = $conn->prepare('SELECT productName, unlockTier, durationDays FROM products WHERE productID = ? AND isActive = 1');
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
    
    // Log the payment intent status for debugging
    error_log('Payment Intent Status Check - PaymentID: ' . $paymentID . ', Status: ' . $paymentIntent->status);
    
    if ($paymentIntent->status === 'succeeded') {
        // Payment succeeded! Insert or update payment record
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
            error_log('Error saving payment: ' . $stmt->error);
            sendError('Failed to save payment record', 500);
        }
        $stmt->close();
        
        // Activate user subscription
        activateUserSubscription($conn, $userID, $productID);
        
        // Send payment confirmation email with PDF receipt attachment
        try {
            // Fetch user details for email
            $userStmt = $conn->prepare('SELECT email, name FROM users WHERE userID = ?');
            $userStmt->bind_param('s', $userID);
            $userStmt->execute();
            $userResult = $userStmt->get_result();
            
            if ($userResult->num_rows > 0) {
                $user = $userResult->fetch_assoc();
                
                // Prepare payment data for PDF receipt (same format as PaymentHistory)
                $paymentDataForReceipt = [
                    'paymentID' => $paymentID,
                    'productName' => $product['productName'],
                    'amount' => $amount,
                    'currency' => $currency,
                    'paymentMethod' => $paymentMethod,
                    'walletType' => $walletType ?? null,
                    'status' => 'completed',
                    'createdAt' => date('Y-m-d H:i:s'),
                    'unlockTier' => $product['unlockTier'] ?? null
                ];
                
                // Send confirmation email with PDF receipt attachment
                $mailService = new MailService();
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
            }
            $userStmt->close();
        } catch (Exception $e) {
            error_log('Email send error for e-wallet payment: ' . $e->getMessage());
            // Don't fail payment if email fails
        }
        
        sendResponse([
            'success' => true,
            'status' => 'completed',
            'message' => 'Payment confirmed and subscription activated!',
            'paymentID' => $paymentID
        ]);
    } else if (in_array($paymentIntent->status, ['processing', 'requires_action', 'requires_payment_method'])) {
        // Payment failed or still processing - SAVE as failed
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
            error_log('Error saving failed payment: ' . $stmt->error);
        }
        $stmt->close();
        
        sendResponse([
            'success' => false,
            'status' => 'failed',
            'message' => 'Payment failed. Please try again.',
            'paymentID' => $paymentID
        ], 200);
    } else if ($paymentIntent->status === 'canceled') {
        // Payment was cancelled - SAVE as cancelled
        $status = 'cancelled';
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
            // Insert new cancelled payment record
            $stmt = $conn->prepare('INSERT INTO payments (paymentID, userID, productID, amount, currency, paymentMethod, paymentGateway, walletType, status, transactionID, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())');
            $stmt->bind_param('sssdssssss', $paymentID, $userID, $productID, $amount, $currency, $paymentMethod, $paymentGateway, $walletType, $status, $paymentIntentID);
        }
        
        if (!$stmt->execute()) {
            error_log('Error saving cancelled payment: ' . $stmt->error);
        }
        $stmt->close();
        
        sendResponse([
            'success' => false,
            'status' => 'cancelled',
            'message' => 'Payment was cancelled.',
            'paymentID' => $paymentID
        ], 200);
    } else {
        sendError('Unexpected payment status: ' . $paymentIntent->status, 400);
    }
    
} catch (Exception $e) {
    error_log('Error checking Stripe payment: ' . $e->getMessage());
    sendError('Failed to verify payment with Stripe: ' . $e->getMessage(), 500);
}

$conn->close();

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
