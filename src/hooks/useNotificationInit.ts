/**
 * useNotificationInit
 *
 * Mounted once in the authenticated tree (AppContent). Initializes local
 * notifications for the signed-in user, so alerts work without opening a
 * settings screen first. Returning to the foreground re-reads the permission
 * (never asks), which picks up a change made in system settings.
 */
import { useEffect } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useAuth } from '@services/auth/AuthContext';
import { notificationService } from '@services/notification/notificationService';

export function useNotificationInit(): void {
  const { user } = useAuth();
  const uid = user?.id;

  useEffect(() => {
    if (!uid) return;
    void notificationService.initialize();
    const subscription = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active') void notificationService.refreshPermission();
    });
    return () => subscription.remove();
  }, [uid]);
}

export default useNotificationInit;
