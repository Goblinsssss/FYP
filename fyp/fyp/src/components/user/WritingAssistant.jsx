import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import UserSidebar from './UserSidebar';
import UserTopBar from '../shared/UserTopBar';
import { FileText, Copy, Check, Sparkles, Loader, CheckCircle2, RefreshCw } from 'lucide-react';
import API_BASE_URL from '../../utils/apiConfig';
import '../../styles/WritingAssistant.css';
import '../../styles/Common.css';

const WritingAssistant = ({ onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [text, setText] = useState('');
  const [paraphrasedText, setParaphrasedText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [warning, setWarning] = useState(null);
  const [copied, setCopied] = useState(false);
  const token = localStorage.getItem('token');
  
  // Get user data from localStorage
  const userStr = localStorage.getItem('user');
  const user = userStr ? JSON.parse(userStr) : null;

  const handleParaphrase = async () => {
    if (!text.trim()) {
      setError('Please enter some text to paraphrase');
      return;
    }

    if (text.trim().length < 10) {
      setError('Text must be at least 10 characters long');
      return;
    }

    if (text.trim().length > 10000) {
      setError('Text must not exceed 10,000 characters');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      setParaphrasedText('');

      const response = await axios.post(`${API_BASE_URL}/paraphrase.php`, {
        text: text.trim()
      }, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.data.success) {
        setParaphrasedText(response.data.paraphrasedText);
        
        // Show warning if output is identical to input
        if (response.data.warning) {
          setWarning(response.data.warning);
          // Clear warning after 8 seconds
          setTimeout(() => setWarning(null), 8000);
        } else {
          setWarning(null);
        }
        setError(null); // Clear any previous errors
      } else {
        setError(response.data.error || 'Failed to paraphrase text');
        setWarning(null);
      }
    } catch (err) {
      console.error('Error paraphrasing:', err);
      let errorMsg = 'Failed to paraphrase text. Please try again.';
      
      if (err.response) {
        errorMsg = err.response.data?.error || errorMsg;
        
        if (err.response.status === 503) {
          errorMsg = err.response.data?.error || 'The paraphrasing service is currently unavailable. Please contact support.';
        } else if (err.response.status === 401 || err.response.status === 403) {
          errorMsg = err.response.data?.error || 'Authentication failed. Please log in again.';
        } else if (err.response.status === 429) {
          errorMsg = 'Too many requests. Please wait a moment and try again.';
        }
      } else if (err.request) {
        errorMsg = 'No response from server. Please check your connection.';
      } else {
        errorMsg = err.message || errorMsg;
      }
      
      setError(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    if (!paraphrasedText) return;

    try {
      await navigator.clipboard.writeText(paraphrasedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy text:', err);
    }
  };

  const handleClear = () => {
    setText('');
    setParaphrasedText('');
    setError(null);
    setWarning(null);
  };

  const wordCount = text.trim().split(/\s+/).filter(word => word.length > 0).length;
  const charCount = text.length;
  const outputWordCount = paraphrasedText ? paraphrasedText.trim().split(/\s+/).filter(word => word.length > 0).length : 0;
  const outputCharCount = paraphrasedText ? paraphrasedText.length : 0;

  return (
    <div className="user-page-layout">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
      <div className="user-page-content">
        <UserTopBar
          title="Writing Assistant / Paraphraser"
          user={user}
          onLogout={onLogout}
        />

        <div className="learning-content">
          <div className="paraphrase-container">
            {/* Left-Right Layout Container */}
            <div className="paraphrase-layout">
              {/* Left Side - Input */}
              <div className="input-panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <FileText size={20} />
                    <h3>Original Text</h3>
                  </div>
                  <div className="text-stats">
                    <span className="stat-badge">
                      <span className="stat-value">{wordCount}</span>
                      <span className="stat-label">words</span>
                    </span>
                    <span className="stat-badge">
                      <span className="stat-value">{charCount}</span>
                      <span className="stat-label">chars</span>
                    </span>
                  </div>
                </div>
                <textarea
                  className="text-input"
                  placeholder="Enter or paste the text you want to paraphrase here... (min 10, max 10,000 characters)"
                  value={text}
                  onChange={(e) => {
                    setText(e.target.value);
                    setError(null);
                  }}
                  rows={20}
                  maxLength={10000}
                />
                <div className="panel-footer">
                  <button
                    className="btn-clear"
                    onClick={handleClear}
                    disabled={loading || !text}
                  >
                    <RefreshCw size={18} />
                    Clear
                  </button>
                  <button
                    className="btn-paraphrase"
                    onClick={handleParaphrase}
                    disabled={loading || !text.trim() || text.trim().length < 10}
                  >
                    {loading ? (
                      <>
                        <Loader className="spinner-icon" size={18} />
                        Paraphrasing...
                      </>
                    ) : (
                      <>
                        <Sparkles size={18} />
                        Paraphrase
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Right Side - Output */}
              <div className="output-panel">
                <div className="panel-header">
                  <div className="panel-title">
                    <CheckCircle2 size={20} style={{ color: '#10b981' }} />
                    <h3>Paraphrased Text</h3>
                  </div>
                  {paraphrasedText && (
                    <button
                      className="btn-copy"
                      onClick={handleCopy}
                      title="Copy to clipboard"
                    >
                      {copied ? (
                        <>
                          <Check size={16} />
                          Copied!
                        </>
                      ) : (
                        <>
                          <Copy size={16} />
                          Copy
                        </>
                      )}
                    </button>
                  )}
                </div>
                <div className="text-output-container">
                  {loading ? (
                    <div className="loading-state">
                      <Loader className="spinner-icon" size={32} />
                      <p>Paraphrasing your text...</p>
                      <span className="loading-hint">This may take a few seconds</span>
                    </div>
                  ) : paraphrasedText ? (
                    <div className="text-output">{paraphrasedText}</div>
                  ) : (
                    <div className="empty-output">
                      <Sparkles size={48} />
                      <p>Your paraphrased text will appear here</p>
                      <span>Enter text on the left and click "Paraphrase" to get started</span>
                    </div>
                  )}
                </div>
                {paraphrasedText && (
                  <div className="panel-footer">
                    <div className="text-stats">
                      <span className="stat-badge">
                        <span className="stat-value">{outputWordCount}</span>
                        <span className="stat-label">words</span>
                      </span>
                      <span className="stat-badge">
                        <span className="stat-value">{outputCharCount}</span>
                        <span className="stat-label">chars</span>
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Warning Message */}
            {warning && (
              <div className="warning-message">
                <span className="warning-icon">⚠️</span>
                <div className="warning-content">
                  <strong>Warning</strong>
                  <p>{warning}</p>
                </div>
              </div>
            )}
            
            {/* Error Message */}
            {error && (
              <div className="error-message">
                <span className="error-icon">❌</span>
                <div className="error-content">
                  <strong>Error</strong>
                  <p>{error}</p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default WritingAssistant;
