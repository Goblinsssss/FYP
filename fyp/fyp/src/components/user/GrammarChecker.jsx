import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { 
  Home, User, Key, LogOut, PenTool, Repeat, BookOpen, 
  Copy, Download, RotateCcw, Volume2, 
  CheckCircle, AlertCircle, Zap, ChevronDown, ChevronRight, Brain, Clock, Trophy, TrendingUp
} from 'lucide-react';
import '../../styles/GrammarChecker.css';
import '../../styles/Common.css';
import UserSidebar from './UserSidebar';

const GrammarChecker = ({ onLogout }) => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inputText, setInputText] = useState('');
  const [corrections, setCorrections] = useState([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('check');
  const [showToast, setShowToast] = useState(false);
  const [toastMessage, setToastMessage] = useState('');

  const handleCheck = async () => {
    if (!inputText.trim()) {
      showToastMessage('Please enter some text to check');
      return;
    }

    setLoading(true);
    try {
      // Mock API call - replace with actual backend call
      await new Promise(resolve => setTimeout(resolve, 1000));
      
      // Mock corrections
      const mockCorrections = [
        { original: 'teh', corrected: 'the', type: 'spelling', message: 'Spelling error' },
        { original: 'its', corrected: 'it\'s', type: 'grammar', message: 'Use contraction: it\'s (it is)' },
        { original: 'their are', corrected: 'there are', type: 'grammar', message: 'Incorrect homophone' }
      ];
      
      setCorrections(mockCorrections);
      setActiveTab('suggestions');
      showToastMessage('Text checked successfully!');
    } catch (error) {
      showToastMessage('Failed to check text');
    } finally {
      setLoading(false);
    }
  };

  const showToastMessage = (message) => {
    setToastMessage(message);
    setShowToast(true);
    setTimeout(() => setShowToast(false), 3000);
  };

  const applySuggestion = (suggestion) => {
    let newText = inputText;
    newText = newText.replace(suggestion.original, suggestion.corrected);
    setInputText(newText);
    showToastMessage(`Applied: ${suggestion.original} → ${suggestion.corrected}`);
  };

  const copyToClipboard = () => {
    navigator.clipboard.writeText(inputText);
    showToastMessage('Copied to clipboard!');
  };

  const downloadText = () => {
    const element = document.createElement('a');
    const file = new Blob([inputText], { type: 'text/plain' });
    element.href = URL.createObjectURL(file);
    element.download = 'grammar-check.txt';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
    showToastMessage('Downloaded successfully!');
  };

  const resetText = () => {
    setInputText('');
    setCorrections([]);
    setActiveTab('check');
  };

  const speak = () => {
    if ('speechSynthesis' in window && inputText.trim()) {
      const utterance = new SpeechSynthesisUtterance(inputText);
      window.speechSynthesis.speak(utterance);
    }
  };

  return (
    <div className="user-page-layout">
      <UserSidebar sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen} onLogout={onLogout} />
      
      <div className="user-page-content">
        {/* Header */}
        <div className="page-header">
          <div className="page-title">
            <h1>Grammar Checker</h1>
          </div>
        </div>

        {/* Main Content */}
        <div className="gc-content">
        <div className="gc-editor-section">
          {/* Text Input */}
          <div className="gc-editor">
            <textarea
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Paste or type your text here... (Min 10 characters)"
              className="gc-textarea"
              spellCheck="true"
            />
            <div className="gc-char-count">
              {inputText.length} characters
            </div>
          </div>

          {/* Action Buttons */}
          <div className="gc-actions">
            <button 
              className="btn-primary" 
              onClick={handleCheck}
              disabled={loading || inputText.length < 10}
            >
              {loading ? 'Checking...' : 'Check Grammar'}
            </button>
            <button className="btn-secondary" onClick={copyToClipboard} disabled={!inputText.trim()}>
              <Copy size={18} /> Copy
            </button>
            <button className="btn-secondary" onClick={resetText}>
              <RotateCcw size={18} /> Reset
            </button>
          </div>
        </div>

        {/* Results Section */}
        <div className="gc-results-section">
          <div className="gc-tabs">
            <button 
              className={`gc-tab ${activeTab === 'check' ? 'active' : ''}`}
              onClick={() => setActiveTab('check')}
            >
              <CheckCircle size={18} />
              Check Results
            </button>
            <button 
              className={`gc-tab ${activeTab === 'suggestions' ? 'active' : ''}`}
              onClick={() => setActiveTab('suggestions')}
            >
              <AlertCircle size={18} />
              Suggestions ({corrections.length})
            </button>
          </div>

          {/* Results Content */}
          <div className="gc-results-content">
            {activeTab === 'check' && (
              <div className="gc-check-results">
                {corrections.length === 0 ? (
                  <div className="gc-empty-state">
                    <CheckCircle size={48} />
                    <p>No corrections needed. Your text looks great!</p>
                  </div>
                ) : (
                  <div className="gc-score">
                    <div className="score-badge">
                      <span className="score-value">{100 - (corrections.length * 5)}</span>
                      <span className="score-label">Score</span>
                    </div>
                    <div className="score-details">
                      <p>Found <strong>{corrections.length} issues</strong> in your text</p>
                      <p>Grade: <strong>Grade {12 - Math.floor(corrections.length / 2)}</strong></p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'suggestions' && (
              <div className="gc-suggestions">
                {corrections.length === 0 ? (
                  <div className="gc-empty-state">
                    <AlertCircle size={48} />
                    <p>Check your text to see suggestions</p>
                  </div>
                ) : (
                  <div className="gc-suggestions-list">
                    {corrections.map((suggestion, index) => (
                      <div key={index} className={`gc-suggestion-item gc-${suggestion.type}`}>
                        <div className="suggestion-header">
                          <span className="suggestion-type">{suggestion.type}</span>
                          <span className="suggestion-text">
                            "<strong>{suggestion.original}</strong>" → "<strong className="corrected">{suggestion.corrected}</strong>"
                          </span>
                        </div>
                        <p className="suggestion-message">{suggestion.message}</p>
                        <button 
                          className="btn-apply"
                          onClick={() => applySuggestion(suggestion)}
                        >
                          Apply Fix
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      {showToast && (
        <div className="gc-toast">
          {toastMessage}
        </div>
      )}
      </div>
    </div>
  );
};

export default GrammarChecker;


