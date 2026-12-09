import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ConfigProvider } from 'antd';
import App from './App';
import { ToastProvider } from '@/components/ui';
import './styles/global.css';

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 0, staleTime: 20_000, refetchOnWindowFocus: false }, mutations: { retry: 0 } }
});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider theme={{ token: { colorPrimary: '#1B4F8A', colorInfo: '#1565C0', colorSuccess: '#2E7D32', colorWarning: '#B26A00', colorError: '#C62828', borderRadius: 8, fontSize: 14, fontFamily: '-apple-system, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", "Segoe UI", sans-serif' } }}>
      <QueryClientProvider client={queryClient}>
        <HashRouter>
          <ToastProvider><App /></ToastProvider>
        </HashRouter>
      </QueryClientProvider>
    </ConfigProvider>
  </React.StrictMode>
);
