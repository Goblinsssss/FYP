<?php

/**
 * JWT Token Generation and Verification
 */

function base64UrlEncode($data) {
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function base64UrlDecode($data) {
    return base64_decode(strtr($data, '-_', '+/') . str_repeat('=', 4 - strlen($data) % 4));
}

function generateJWT($payload, $secret) {
    $headers = json_encode(['typ' => 'JWT', 'alg' => 'HS256']);
    $payload_encoded = json_encode($payload);
    
    $base64UrlHeader = base64UrlEncode($headers);
    $base64UrlPayload = base64UrlEncode($payload_encoded);
    
    $signature = hash_hmac('sha256', $base64UrlHeader . "." . $base64UrlPayload, $secret, true);
    $base64UrlSignature = base64UrlEncode($signature);
    
    $jwt = $base64UrlHeader . "." . $base64UrlPayload . "." . $base64UrlSignature;
    
    return $jwt;
}

function verifyJWT($token, $secret) {
    $parts = explode('.', $token);
    
    if (count($parts) !== 3) {
        return null;
    }
    
    list($base64UrlHeader, $base64UrlPayload, $base64UrlSignature) = $parts;
    
    $signature = hash_hmac('sha256', $base64UrlHeader . "." . $base64UrlPayload, $secret, true);
    $base64UrlSignatureCheck = base64UrlEncode($signature);
    
    if ($base64UrlSignatureCheck !== $base64UrlSignature) {
        return null;
    }
    
    $payload = json_decode(base64UrlDecode($base64UrlPayload), true);
    
    if (!is_array($payload)) {
        return null;
    }
    
    return $payload;
}

function getAuthToken() {
    $authHeader = null;
    
    if (isset($_SERVER['HTTP_AUTHORIZATION'])) {
        $authHeader = $_SERVER['HTTP_AUTHORIZATION'];
    } elseif (isset($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $authHeader = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    }
    
    if (!$authHeader || strpos($authHeader, 'Bearer ') === false) {
        return null;
    }
    
    return str_replace('Bearer ', '', $authHeader);
}

