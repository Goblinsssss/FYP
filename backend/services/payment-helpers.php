<?php

/**
 * Payment Helper Functions
 * Utility functions for payment processing
 */

require_once __DIR__ . '/../services/stripe-service.php';

/**
 * Refund a completed payment
 * 
 * @param mysqli $conn - Database connection
 * @param string $paymentID - Payment ID to refund
 * @return array - Success/error response
 */
function refundPayment($conn, $paymentID) {
    try {
        // Get payment details
        $stmt = $conn->prepare('SELECT * FROM payments WHERE paymentID = ?');
        $stmt->bind_param('s', $paymentID);
        $stmt->execute();
        $result = $stmt->get_result();
        
        if ($result->num_rows === 0) {
            return ['success' => false, 'error' => 'Payment not found'];
        }
        
        $payment = $result->fetch_assoc();
        $stmt->close();
        
        if ($payment['status'] !== 'completed') {
            return ['success' => false, 'error' => 'Only completed payments can be refunded'];
        }
        
        if ($payment['paymentGateway'] === 'stripe') {
            $stripeService = new StripePaymentService();
            $refund = $stripeService->refundPayment($payment['transactionID']);
            
            // Update payment status
            $stmt = $conn->prepare('UPDATE payments SET status = ? WHERE paymentID = ?');
            $status = 'refunded';
            $stmt->bind_param('ss', $status, $paymentID);
            $stmt->execute();
            $stmt->close();
            
            return ['success' => true, 'refund' => $refund];
        }
        
        return ['success' => false, 'error' => 'Refund not supported for this payment gateway'];
        
    } catch (Exception $e) {
        return ['success' => false, 'error' => $e->getMessage()];
    }
}

/**
 * Get payment history for a user
 * 
 * @param mysqli $conn - Database connection
 * @param string $userID - User ID
 * @param int $limit - Number of records to fetch
 * @return array - Payment records
 */
function getUserPaymentHistory($conn, $userID, $limit = 50) {
    $stmt = $conn->prepare('
        SELECT 
            p.paymentID,
            p.productID,
            p.amount,
            p.paymentMethod,
            p.paymentGateway,
            p.status,
            p.createdAt,
            prod.productName
        FROM payments p
        JOIN products prod ON p.productID = prod.productID
        WHERE p.userID = ?
        ORDER BY p.createdAt DESC
        LIMIT ?
    ');
    
    $stmt->bind_param('si', $userID, $limit);
    $stmt->execute();
    $result = $stmt->get_result();
    
    $payments = [];
    while ($row = $result->fetch_assoc()) {
        $payments[] = $row;
    }
    
    $stmt->close();
    return $payments;
}

/**
 * Get subscription status for a user
 * 
 * @param mysqli $conn - Database connection
 * @param string $userID - User ID
 * @return array|null - Subscription info or null
 */
function getUserSubscriptionStatus($conn, $userID) {
    $stmt = $conn->prepare('
        SELECT 
            userID,
            subscriptionTier,
            subscriptionEndsAt
        FROM users
        WHERE userID = ?
    ');
    
    $stmt->bind_param('s', $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    
    if ($result->num_rows === 0) {
        return null;
    }
    
    $user = $result->fetch_assoc();
    $stmt->close();
    
    return [
        'tier' => $user['subscriptionTier'] ?? 'free',
        'endsAt' => $user['subscriptionEndsAt'],
        'isExpired' => $user['subscriptionEndsAt'] && strtotime($user['subscriptionEndsAt']) < time()
    ];
}

/**
 * Activate user subscription
 * 
 * @param mysqli $conn - Database connection
 * @param string $userID - User ID
 * @param string $productID - Product ID
 * @return bool - Success status
 */
function activateUserSubscription($conn, $userID, $productID) {
    try {
        // Get product details
        $stmt = $conn->prepare('SELECT unlockTier, durationDays FROM products WHERE productID = ?');
        $stmt->bind_param('s', $productID);
        $stmt->execute();
        $result = $stmt->get_result();
        
        if ($result->num_rows === 0) {
            return false;
        }
        
        $product = $result->fetch_assoc();
        $stmt->close();
        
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
        $result = $stmt->execute();
        $stmt->close();
        
        return $result;
        
    } catch (Exception $e) {
        return false;
    }
}

/**
 * Check if subscription is active
 * 
 * @param array $subscription - Subscription data from getUserSubscriptionStatus()
 * @return bool - True if active
 */
function isSubscriptionActive($subscription) {
    if (!$subscription || !isset($subscription['tier'])) {
        return false;
    }
    
    if ($subscription['tier'] === 'free') {
        return false;
    }
    
    if ($subscription['isExpired']) {
        return false;
    }
    
    return true;
}

/**
 * Get payment statistics for admin
 * 
 * @param mysqli $conn - Database connection
 * @param string $dateFrom - From date (Y-m-d)
 * @param string $dateTo - To date (Y-m-d)
 * @return array - Statistics
 */
function getPaymentStatistics($conn, $dateFrom, $dateTo) {
    $stmt = $conn->prepare('
        SELECT 
            COUNT(*) as totalPayments,
            SUM(CASE WHEN status = "completed" THEN 1 ELSE 0 END) as completedPayments,
            SUM(CASE WHEN status = "failed" THEN 1 ELSE 0 END) as failedPayments,
            SUM(CASE WHEN status = "completed" THEN amount ELSE 0 END) as totalRevenue,
            AVG(CASE WHEN status = "completed" THEN amount ELSE NULL END) as averageOrderValue,
            COUNT(DISTINCT userID) as uniqueCustomers
        FROM payments
        WHERE DATE(createdAt) BETWEEN ? AND ?
    ');
    
    $stmt->bind_param('ss', $dateFrom, $dateTo);
    $stmt->execute();
    $result = $stmt->get_result();
    $stats = $result->fetch_assoc();
    $stmt->close();
    
    return $stats;
}

/**
 * Validate payment data before processing
 * 
 * @param array $data - Payment data
 * @return array - Validation result with errors if any
 */
function validatePaymentData($data) {
    $errors = [];
    
    if (empty($data['productID'])) {
        $errors[] = 'Product ID is required';
    }
    
    if (empty($data['paymentMethod'])) {
        $errors[] = 'Payment method is required';
    } elseif (!in_array($data['paymentMethod'], ['credit_card', 'ewallet'])) {
        $errors[] = 'Invalid payment method';
    }
    
    if (empty($data['paymentGateway'])) {
        $errors[] = 'Payment gateway is required';
    } elseif (!in_array($data['paymentGateway'], ['stripe', 'grabpay'])) {
        $errors[] = 'Invalid payment gateway';
    }
    
    // Validate method-gateway combination
    if ($data['paymentMethod'] === 'credit_card' && $data['paymentGateway'] !== 'stripe') {
        $errors[] = 'Credit card only supports Stripe';
    }
    
    if ($data['paymentMethod'] === 'ewallet' && $data['paymentGateway'] !== 'grabpay') {
        $errors[] = 'E-wallet only supports GrabPay';
    }
    
    return [
        'valid' => empty($errors),
        'errors' => $errors
    ];
}

?>
