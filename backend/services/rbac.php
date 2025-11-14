<?php
/**
 * Role-Based Access Control Service for Admin Panel
 * 
 * Roles:
 * - super_admin: Full CRUD access, can manage admins, immune to lockout
 * - admin: Read-only access (view only), subject to lockout
 */

// Define permissions for each role
define('ROLE_PERMISSIONS', [
    'super_admin' => [
        'users' => ['create', 'read', 'update', 'delete', 'archive'],
        'content' => ['create', 'read', 'update', 'delete', 'archive'],
        'categories' => ['create', 'read', 'update', 'delete', 'archive'],
        'quizzes' => ['create', 'read', 'update', 'delete', 'archive'],
        'exercises' => ['create', 'read', 'update', 'delete', 'archive'],
        'challenges' => ['create', 'read', 'update', 'delete', 'archive'],
        'products' => ['create', 'read', 'update', 'delete', 'archive'],
        'admins' => ['create', 'read', 'update', 'delete', 'archive'],
        'settings' => ['read', 'update'],
        'reports' => ['read'],
        'feedback' => ['read', 'update', 'delete'],
        'payments' => ['read'],
    ],
    'admin' => [
        'users' => ['read'],
        'content' => ['read'],
        'categories' => ['read'],
        'quizzes' => ['read'],
        'exercises' => ['read'],
        'challenges' => ['read'],
        'products' => ['read'],
        'admins' => [], // Cannot view other admins
        'settings' => ['read'],
        'reports' => ['read'],
        'feedback' => ['read'],
        'payments' => ['read'],
    ]
]);

/**
 * Check if user has permission for a resource and action
 * 
 * @param string $role User role (super_admin, admin)
 * @param string $resource Resource name (users, content, etc.)
 * @param string $action Action to perform (create, read, update, delete, archive)
 * @return bool True if has permission
 */
function hasPermission($role, $resource, $action) {
    if (!isset(ROLE_PERMISSIONS[$role])) {
        return false;
    }
    
    if (!isset(ROLE_PERMISSIONS[$role][$resource])) {
        return false;
    }
    
    return in_array($action, ROLE_PERMISSIONS[$role][$resource]);
}

/**
 * Check if user can perform action, send error if not
 * 
 * @param string $role User role
 * @param string $resource Resource name
 * @param string $action Action to perform
 * @return void Exits with error if no permission
 */
function requirePermission($role, $resource, $action) {
    if (!hasPermission($role, $resource, $action)) {
        http_response_code(403);
        echo json_encode([
            'success' => false,
            'error' => 'Access denied. You do not have permission to perform this action.',
            'required_permission' => "$resource:$action",
            'your_role' => $role
        ]);
        exit;
    }
}

/**
 * Check if user is super admin
 * 
 * @param string $role User role
 * @return bool True if super admin
 */
function isSuperAdmin($role) {
    return $role === 'super_admin';
}

/**
 * Check if user is any admin (super_admin or admin)
 * 
 * @param string $role User role
 * @return bool True if any admin
 */
function isAdmin($role) {
    return in_array($role, ['super_admin', 'admin']);
}

/**
 * Get user role from JWT token
 * 
 * @param array $userData Decoded JWT payload
 * @return string User role (default: 'admin')
 */
function getUserRole($userData) {
    return $userData['role'] ?? 'admin';
}

/**
 * Require super admin access
 * 
 * @param string $role User role
 * @return void Exits with error if not super admin
 */
function requireSuperAdmin($role) {
    if (!isSuperAdmin($role)) {
        http_response_code(403);
        echo json_encode([
            'success' => false,
            'error' => 'Access denied. Super admin privileges required.',
            'your_role' => $role
        ]);
        exit;
    }
}

/**
 * Get all permissions for a role
 * 
 * @param string $role User role
 * @return array Permissions array
 */
function getRolePermissions($role) {
    return ROLE_PERMISSIONS[$role] ?? [];
}

/**
 * Check if role is subject to login lockout
 * Super admins are immune to lockout
 * 
 * @param string $role User role
 * @return bool True if subject to lockout
 */
function isSubjectToLockout($role) {
    return $role !== 'super_admin';
}
?>
