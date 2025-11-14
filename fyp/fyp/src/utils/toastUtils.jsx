import React from 'react';
import { AlertCircle, CheckCircle, Info, AlertTriangle } from 'lucide-react';
import '../styles/Toast.css';

let toastId = 0;

const toastContainer = {
  toasts: [],
  listeners: [],
  
  subscribe: function(listener) {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter(l => l !== listener);
    };
  },
  
  notify: function(toasts) {
    this.listeners.forEach(listener => listener(toasts));
  },
  
  show: function(message, type = 'info', duration = 3000) {
    const id = toastId++;
    const toast = { id, message, type };
    
    this.toasts.push(toast);
    this.notify([...this.toasts]);
    
    if (duration > 0) {
      setTimeout(() => {
        this.toasts = this.toasts.filter(t => t.id !== id);
        this.notify([...this.toasts]);
      }, duration);
    }
    
    return id;
  },
  
  success: function(message, duration = 3000) {
    return this.show(message, 'success', duration);
  },
  
  error: function(message, duration = 3000) {
    return this.show(message, 'error', duration);
  },
  
  info: function(message, duration = 3000) {
    return this.show(message, 'info', duration);
  },
  
  warning: function(message, duration = 3000) {
    return this.show(message, 'warning', duration);
  },
  
  remove: function(id) {
    this.toasts = this.toasts.filter(t => t.id !== id);
    this.notify([...this.toasts]);
  }
};

export const Toast = () => {
  const [toasts, setToasts] = React.useState([]);
  
  React.useEffect(() => {
    return toastContainer.subscribe(setToasts);
  }, []);
  
  return (
    <div className="toast-container">
      {toasts.map(toast => {
        const getIcon = () => {
          switch(toast.type) {
            case 'success':
              return <CheckCircle size={20} />;
            case 'error':
              return <AlertCircle size={20} />;
            case 'warning':
              return <AlertTriangle size={20} />;
            case 'info':
            default:
              return <Info size={20} />;
          }
        };
        
        return (
          <div key={toast.id} className={`toast toast-${toast.type}`}>
            <div className="toast-icon">
              {getIcon()}
            </div>
            <div className="toast-message">
              {toast.message}
            </div>
            <button 
              className="toast-close"
              onClick={() => toastContainer.remove(toast.id)}
            >
              ×
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default toastContainer;
