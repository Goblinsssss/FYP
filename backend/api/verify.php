<?php
require_once '../config.php';
require_once '../jwt.php';

if ($_SERVER['REQUEST_METHOD'] !== 'GET') {
    sendError('Method not allowed', 405);
}

$token = getAuthToken();

if (!$token) {
    sendError('No token provided', 401);
}

$decoded = verifyJWT($token, JWT_SECRET);

if (!$decoded) {
    sendError('Invalid token', 401);
}

// Check if token is expired
if (isset($decoded['exp']) && $decoded['exp'] < time()) {
    sendError('Token expired', 401);
}

sendResponse(['user' => $decoded]);
?>
