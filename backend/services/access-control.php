<?php
/**
 * Access Control Service
 * Checks if user can access exercises/quizzes based on subscription
 */
require_once '../config.php';

/**
 * Check if user has premium subscription
 * @param mysqli $conn Database connection
 * @param string $userID User ID
 * @return bool True if user has active premium subscription
 */
function hasPremiumSubscription($conn, $userID) {
    $stmt = $conn->prepare("SELECT subscriptionTier, subscriptionEndsAt FROM users WHERE userID = ?");
    if (!$stmt) {
        error_log("Access control: Failed to prepare query: " . $conn->error);
        return false;
    }
    
    $stmt->bind_param("s", $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    $user = $result->fetch_assoc();
    $stmt->close();
    
    if (!$user) {
        return false;
    }
    
    $tier = $user['subscriptionTier'] ?? null;
    $endsAt = $user['subscriptionEndsAt'] ?? null;
    
    // Check if subscription is active
    if ($tier && ($tier === 'premium' || $tier === 'higher_premium')) {
        // If no end date, it's a lifetime subscription
        if ($endsAt === null) {
            return true;
        }
        
        // Check if subscription hasn't expired
        $endDate = new DateTime($endsAt);
        $now = new DateTime();
        return $now < $endDate;
    }
    
    return false;
}

/**
 * Check if a user can access content based on difficulty level and subscription.
 * Difficulty rules:
 * - Beginner: always allowed
 * - Intermediate/Advanced: require subscription (premium or higher)
 */
function checkContentAccess($conn, $userID, $difficultyLevel) {
    // Beginner is always free
    if ($difficultyLevel === 'Beginner') {
        return [
            'allowed' => true,
            'reason' => 'free_level',
            'requiresPayment' => false
        ];
    }
    
    // Check premium subscription
    $hasPremium = hasPremiumSubscription($conn, $userID);
    
    if ($hasPremium) {
        return [
            'allowed' => true,
            'reason' => 'premium_subscription',
            'requiresPayment' => false
        ];
    }
    
    // Intermediate and Advanced require payment
    return [
        'allowed' => false,
        'reason' => 'subscription_required',
        'requiresPayment' => true,
        'message' => 'This content requires a premium subscription. Please subscribe to continue.'
    ];
}

/**
 * Check if user can access a content tier (free, premium, pro)
 * @param mysqli $conn
 * @param string $userID
 * @param string|null $contentTier 'free' | 'premium' | 'pro' | null
 * @return array ['allowed' => bool, 'reason' => string]
 */
function checkTierAccess($conn, $userID, $contentTier) {
    // Default/null tier treated as 'free'
    $tier = strtolower(trim((string)$contentTier));
    if ($tier === '' || $tier === 'free' || $tier === null) {
        return ['allowed' => true, 'reason' => 'tier_free'];
    }

    // Fetch user's subscription
    $stmt = $conn->prepare("SELECT subscriptionTier, subscriptionEndsAt FROM users WHERE userID = ?");
    if (!$stmt) {
        return ['allowed' => false, 'reason' => 'db_error'];
    }
    $stmt->bind_param('s', $userID);
    $stmt->execute();
    $res = $stmt->get_result();
    $user = $res ? $res->fetch_assoc() : null;
    $stmt->close();

    $userTier = strtolower(trim((string)($user['subscriptionTier'] ?? 'free')));
    $endsAt = $user['subscriptionEndsAt'] ?? null;

    $active = false;
    if ($userTier !== 'free') {
        if ($endsAt === null) {
            $active = true;
        } else {
            try {
                $endDate = new DateTime($endsAt);
                $now = new DateTime();
                $active = $now < $endDate;
            } catch (Exception $e) {
                $active = false;
            }
        }
    }

    // Normalize tiers: treat 'higher_premium' as 'pro'
    if ($userTier === 'higher_premium') { $userTier = 'pro'; }

    // Access matrix
    // free content: everyone
    // premium content: premium/pro active users
    // pro content: pro active users only
    if ($tier === 'premium') {
        if ($active && ($userTier === 'premium' || $userTier === 'pro')) {
            return ['allowed' => true, 'reason' => 'tier_premium_ok'];
        }
        return ['allowed' => false, 'reason' => 'tier_premium_required'];
    }
    if ($tier === 'pro') {
        if ($active && $userTier === 'pro') {
            return ['allowed' => true, 'reason' => 'tier_pro_ok'];
        }
        return ['allowed' => false, 'reason' => 'tier_pro_required'];
    }

    // Unknown tier, default deny to be safe
    return ['allowed' => false, 'reason' => 'tier_unknown'];
}

/**
 * Get user subscription status
 * @param mysqli $conn Database connection
 * @param string $userID User ID
 * @return array Subscription details
 */
function getUserSubscriptionStatus($conn, $userID) {
    $stmt = $conn->prepare("SELECT subscriptionTier, subscriptionEndsAt FROM users WHERE userID = ?");
    $stmt->bind_param("s", $userID);
    $stmt->execute();
    $result = $stmt->get_result();
    $user = $result->fetch_assoc();
    $stmt->close();
    
    $tier = $user['subscriptionTier'] ?? null;
    $endsAt = $user['subscriptionEndsAt'] ?? null;
    
    $isActive = false;
    $daysRemaining = null;
    
    if ($tier && ($tier === 'premium' || $tier === 'higher_premium')) {
        if ($endsAt === null) {
            $isActive = true;
        } else {
            $endDate = new DateTime($endsAt);
            $now = new DateTime();
            $isActive = $now < $endDate;
            
            if ($isActive) {
                $diff = $now->diff($endDate);
                $daysRemaining = $diff->days;
            }
        }
    }
    
    return [
        'tier' => $tier,
        'isActive' => $isActive,
        'endsAt' => $endsAt,
        'daysRemaining' => $daysRemaining
    ];
}
?>

