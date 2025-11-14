<?php
/**
 * Admin Management API
 * Allows super_admin to perform CRUD operations on admin accounts
 * Regular admins cannot access this endpoint
 */

require_once '../cors.php';
require_once '../config.php';
require_once '../jwt.php';
require_once '../services/rbac.php';

// Authenticate and get user data
$headers = getallheaders();
$authHeader = $headers['Authorization'] ?? $headers['authorization'] ?? '';

if (empty($authHeader) || !preg_match('/Bearer\s(\S+)/', $authHeader, $matches)) {
    sendError('Authorization token required', 401);
}

$token = $matches[1];
$userData = verifyJWT($token, JWT_SECRET);

if (!$userData) {
    sendError('Invalid or expired token', 401);
}

$userRole = getUserRole($userData);

// Only super_admin can manage admins
requireSuperAdmin($userRole);

$conn = getDBConnection();
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

/**
 * GET: List all admins or get single admin
 */
if ($method === 'GET') {
    if ($action === 'single' && isset($_GET['id'])) {
        // Get single admin
        $adminID = $_GET['id'];
        
        $stmt = $conn->prepare("
            SELECT adminID, name, email, role, createdAt, lastLogin, isArchive, failed_attempts, locked_until
            FROM admin 
            WHERE adminID = ?
        ");
        $stmt->bind_param('s', $adminID);
        $stmt->execute();
        $result = $stmt->get_result();
        
        if ($result->num_rows === 0) {
            sendError('Admin not found', 404);
        }
        
        $admin = $result->fetch_assoc();
        $stmt->close();
        
        sendResponse([
            'success' => true,
            'admin' => $admin
        ]);
    } else {
        // List all admins (excluding archived by default)
        $includeArchived = isset($_GET['include_archived']) && $_GET['include_archived'] === 'true';
        
        $query = "
            SELECT adminID, name, email, role, createdAt, lastLogin, isArchive, failed_attempts, locked_until
            FROM admin 
        ";
        
        if (!$includeArchived) {
            $query .= " WHERE isArchive = 0";
        }
        
        $query .= " ORDER BY createdAt DESC";
        
        $result = $conn->query($query);
        $admins = [];
        
        while ($row = $result->fetch_assoc()) {
            $admins[] = $row;
        }
        
        sendResponse([
            'success' => true,
            'admins' => $admins,
            'total' => count($admins)
        ]);
    }
}

/**
 * POST: Create new admin
 */
if ($method === 'POST' && $action === 'create') {
    $data = getJsonInput();
    
    $name = trim($data['name'] ?? '');
    $email = trim($data['email'] ?? '');
    $password = $data['password'] ?? '';
    $role = $data['role'] ?? 'admin';
    
    // Validation
    if (empty($name) || empty($email) || empty($password)) {
        sendError('Name, email, and password are required', 400);
    }
    
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        sendError('Invalid email format', 400);
    }
    
    if (strlen($password) < 8) {
        sendError('Password must be at least 8 characters', 400);
    }
    
    if (!in_array($role, ['super_admin', 'admin'])) {
        sendError('Invalid role. Must be super_admin or admin', 400);
    }
    
    // Check if email already exists
    $stmt = $conn->prepare("SELECT adminID FROM admin WHERE email = ?");
    $stmt->bind_param('s', $email);
    $stmt->execute();
    $result = $stmt->get_result();
    
    if ($result->num_rows > 0) {
        sendError('Email already exists', 409);
    }
    $stmt->close();
    
    // Generate admin ID
    $adminID = 'A' . str_pad(rand(1, 99999), 5, '0', STR_PAD_LEFT);
    
    // Check if ID exists (regenerate if needed)
    $stmt = $conn->prepare("SELECT adminID FROM admin WHERE adminID = ?");
    $stmt->bind_param('s', $adminID);
    $stmt->execute();
    $result = $stmt->get_result();
    
    while ($result->num_rows > 0) {
        $adminID = 'A' . str_pad(rand(1, 99999), 5, '0', STR_PAD_LEFT);
        $stmt->bind_param('s', $adminID);
        $stmt->execute();
        $result = $stmt->get_result();
    }
    $stmt->close();
    
    // Hash password
    $hashedPassword = password_hash($password, PASSWORD_DEFAULT);
    
    // Insert new admin
    $stmt = $conn->prepare("
        INSERT INTO admin (adminID, name, email, password, role, createdAt, failed_attempts, isArchive) 
        VALUES (?, ?, ?, ?, ?, NOW(), 0, 0)
    ");
    $stmt->bind_param('sssss', $adminID, $name, $email, $hashedPassword, $role);
    
    if ($stmt->execute()) {
        $stmt->close();
        
        sendResponse([
            'success' => true,
            'message' => 'Admin created successfully',
            'admin' => [
                'adminID' => $adminID,
                'name' => $name,
                'email' => $email,
                'role' => $role
            ]
        ]);
    } else {
        sendError('Failed to create admin: ' . $stmt->error, 500);
    }
}

/**
 * PUT: Update admin
 */
if ($method === 'PUT' && $action === 'update') {
    $data = getJsonInput();
    
    $adminID = $data['adminID'] ?? '';
    $name = trim($data['name'] ?? '');
    $email = trim($data['email'] ?? '');
    $role = $data['role'] ?? '';
    $password = $data['password'] ?? null;
    
    if (empty($adminID)) {
        sendError('Admin ID is required', 400);
    }
    
    // Build update query dynamically
    $updates = [];
    $types = '';
    $params = [];
    
    if (!empty($name)) {
        $updates[] = "name = ?";
        $types .= 's';
        $params[] = $name;
    }
    
    if (!empty($email)) {
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
            sendError('Invalid email format', 400);
        }
        
        // Check if email is already used by another admin
        $stmt = $conn->prepare("SELECT adminID FROM admin WHERE email = ? AND adminID != ?");
        $stmt->bind_param('ss', $email, $adminID);
        $stmt->execute();
        $result = $stmt->get_result();
        
        if ($result->num_rows > 0) {
            sendError('Email already exists', 409);
        }
        $stmt->close();
        
        $updates[] = "email = ?";
        $types .= 's';
        $params[] = $email;
    }
    
    if (!empty($role) && in_array($role, ['super_admin', 'admin'])) {
        $updates[] = "role = ?";
        $types .= 's';
        $params[] = $role;
    }
    
    if (!empty($password)) {
        if (strlen($password) < 8) {
            sendError('Password must be at least 8 characters', 400);
        }
        $hashedPassword = password_hash($password, PASSWORD_DEFAULT);
        $updates[] = "password = ?";
        $types .= 's';
        $params[] = $hashedPassword;
    }
    
    if (empty($updates)) {
        sendError('No fields to update', 400);
    }
    
    $params[] = $adminID;
    $types .= 's';
    
    $query = "UPDATE admin SET " . implode(', ', $updates) . " WHERE adminID = ?";
    $stmt = $conn->prepare($query);
    $stmt->bind_param($types, ...$params);
    
    if ($stmt->execute()) {
        if ($stmt->affected_rows === 0) {
            sendError('Admin not found or no changes made', 404);
        }
        
        $stmt->close();
        
        sendResponse([
            'success' => true,
            'message' => 'Admin updated successfully'
        ]);
    } else {
        sendError('Failed to update admin: ' . $stmt->error, 500);
    }
}

/**
 * DELETE: Archive/Unarchive admin
 */
if ($method === 'DELETE' || ($method === 'POST' && $action === 'archive')) {
    $data = getJsonInput();
    
    $adminID = $data['adminID'] ?? $_GET['id'] ?? '';
    $archive = $data['archive'] ?? true; // true = archive, false = unarchive
    
    if (empty($adminID)) {
        sendError('Admin ID is required', 400);
    }
    
    // Cannot archive yourself
    if ($adminID === $userData['id']) {
        sendError('Cannot archive your own account', 400);
    }
    
    $isArchive = $archive ? 1 : 0;
    
    $stmt = $conn->prepare("UPDATE admin SET isArchive = ? WHERE adminID = ?");
    $stmt->bind_param('is', $isArchive, $adminID);
    
    if ($stmt->execute()) {
        if ($stmt->affected_rows === 0) {
            sendError('Admin not found', 404);
        }
        
        $stmt->close();
        
        $message = $archive ? 'Admin archived successfully' : 'Admin restored successfully';
        
        sendResponse([
            'success' => true,
            'message' => $message
        ]);
    } else {
        sendError('Failed to update admin: ' . $stmt->error, 500);
    }
}

/**
 * POST: Reset admin password or unlock account (super_admin only)
 */
if ($method === 'POST' && $action === 'reset-password') {
    $data = getJsonInput();
    
    $adminID = $data['adminID'] ?? '';
    $newPassword = $data['newPassword'] ?? '';
    $clearLockoutOnly = $data['clearLockoutOnly'] ?? false;
    
    if (empty($adminID)) {
        sendError('Admin ID is required', 400);
    }
    
    // If clearLockoutOnly is true, just clear lockout without changing password
    if ($clearLockoutOnly) {
        $stmt = $conn->prepare("
            UPDATE admin 
            SET failed_attempts = 0, locked_until = NULL 
            WHERE adminID = ?
        ");
        $stmt->bind_param('s', $adminID);
        
        if ($stmt->execute()) {
            if ($stmt->affected_rows === 0) {
                sendError('Admin not found or already unlocked', 404);
            }
            
            $stmt->close();
            
            sendResponse([
                'success' => true,
                'message' => 'Account unlocked successfully'
            ]);
        } else {
            sendError('Failed to unlock account: ' . $stmt->error, 500);
        }
        exit;
    }
    
    // Otherwise, reset password and clear lockout
    if (empty($newPassword)) {
        sendError('New password is required', 400);
    }
    
    if (strlen($newPassword) < 8) {
        sendError('Password must be at least 8 characters', 400);
    }
    
    $hashedPassword = password_hash($newPassword, PASSWORD_DEFAULT);
    
    // Also clear lockout when resetting password
    $stmt = $conn->prepare("
        UPDATE admin 
        SET password = ?, failed_attempts = 0, locked_until = NULL 
        WHERE adminID = ?
    ");
    $stmt->bind_param('ss', $hashedPassword, $adminID);
    
    if ($stmt->execute()) {
        if ($stmt->affected_rows === 0) {
            sendError('Admin not found', 404);
        }
        
        $stmt->close();
        
        sendResponse([
            'success' => true,
            'message' => 'Password reset successfully and lockout cleared'
        ]);
    } else {
        sendError('Failed to reset password: ' . $stmt->error, 500);
    }
}

sendError('Invalid request', 400);
?>
