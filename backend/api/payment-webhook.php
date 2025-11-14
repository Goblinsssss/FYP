<?php
header('Content-Type: application/json');

require_once '../config.php';
require_once '../services/stripe-service.php';

// Get raw POST data
$payload = @file_get_contents('php://input');
$sig_header = $_SERVER['HTTP_STRIPE_SIGNATURE'] ?? '';

if (empty($sig_header)) {
    // GrabPay webhook
    handleGrabPayWebhook($payload);
} else {
    // Stripe webhook
    handleStripeWebhook($payload, $sig_header);
}

function handleStripeWebhook($payload, $sig_header) {
    try {
        $stripeService = new StripePaymentService();
        $event = $stripeService->constructWebhookEvent($payload, $sig_header);
        
        $conn = getDBConnection();
        
        if ($event->type === 'payment_intent.succeeded') {
            $paymentIntent = $event->data->object;
            $paymentID = $paymentIntent->metadata->paymentID ?? null;
            
            if ($paymentID) {
                // Update payment status
                $stmt = $conn->prepare('UPDATE payments SET status = ? WHERE paymentID = ?');
                $status = 'completed';
                $stmt->bind_param('ss', $status, $paymentID);
                $stmt->execute();
                $stmt->close();
                
                // Get payment details to activate subscription
                $stmt = $conn->prepare('SELECT userID, productID FROM payments WHERE paymentID = ?');
                $stmt->bind_param('s', $paymentID);
                $stmt->execute();
                $result = $stmt->get_result();
                $payment = $result->fetch_assoc();
                $stmt->close();
                
                if ($payment) {
                    activateUserSubscription($conn, $payment['userID'], $payment['productID']);
                }
            }
        } elseif ($event->type === 'payment_intent.payment_failed') {
            $paymentIntent = $event->data->object;
            $paymentID = $paymentIntent->metadata->paymentID ?? null;
            
            if ($paymentID) {
                $stmt = $conn->prepare('UPDATE payments SET status = ? WHERE paymentID = ?');
                $status = 'failed';
                $stmt->bind_param('ss', $status, $paymentID);
                $stmt->execute();
                $stmt->close();
            }
        }
        
        $conn->close();
        http_response_code(200);
        echo json_encode(['received' => true]);
        
    } catch (Exception $e) {
        http_response_code(400);
        echo json_encode(['error' => $e->getMessage()]);
    }
}

function handleGrabPayWebhook($payload) {
    $data = json_decode($payload, true);
    $conn = getDBConnection();
    
    $partnerTxID = $data['partnerTxID'] ?? '';
    $status = $data['status'] ?? '';
    
    if (!empty($partnerTxID)) {
        $paymentStatus = ($status === 'SUCCESS') ? 'completed' : 'failed';
        
        $stmt = $conn->prepare('UPDATE payments SET status = ? WHERE paymentID = ?');
        $stmt->bind_param('ss', $paymentStatus, $partnerTxID);
        $stmt->execute();
        $stmt->close();
        
        if ($paymentStatus === 'completed') {
            // Get payment details to activate subscription
            $stmt = $conn->prepare('SELECT userID, productID FROM payments WHERE paymentID = ?');
            $stmt->bind_param('s', $partnerTxID);
            $stmt->execute();
            $result = $stmt->get_result();
            $payment = $result->fetch_assoc();
            $stmt->close();
            
            if ($payment) {
                activateUserSubscription($conn, $payment['userID'], $payment['productID']);
            }
        }
    }
    
    $conn->close();
    http_response_code(200);
    echo json_encode(['received' => true]);
}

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
?>

