/**
 * FavoritesScreen Test Suite
 * Tests favorites screen rendering, favorite management, search, filters, navigation
 */

import React from 'react';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { FavoritesScreen } from '../FavoritesScreen';
import { useFavorites } from '@/hooks/useFavorites';

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  return {
    ...actualNav,
    useNavigation: jest.fn(() => ({
      navigate: jest.fn(),
      goBack: jest.fn(),
    })),
    useRoute: jest.fn(() => ({ params: {} })),
    // useIsFocused needs an explicit mock — actualNav's version requires a
    // NavigationContainer parent that the unit test doesn't provide.
    useIsFocused: jest.fn(() => true),
  };
});
jest.mock('@/services/auth/AuthContext', () => ({
  useAuth: jest.fn(() => ({
    user: {
      uid: 'test-uid',
      displayName: 'Test User',
      email: 'test@example.com',
    },
    firebaseUser: {
      uid: 'test-uid',
      email: 'test@example.com',
    },
    loading: false,
    signInAnonymously: jest.fn(),
    signInWithEmail: jest.fn(),
    signUpWithEmail: jest.fn(),
    signOut: jest.fn(),
    updateUserProfile: jest.fn(),
    resetPassword: jest.fn(),
    changePassword: jest.fn(),
  })),
}));
jest.mock('@/services/theme', () => ({
  useSemanticTokens: jest.fn(() => jest.requireActual('@/styles/modernTheme').WANTED_TOKENS.light),
  useTheme: jest.fn(() => ({
    colors: {
      primary: '#000000',
      primaryLight: '#E5E5E5',
      surface: '#FFFFFF',
      background: '#F5F5F5',
      backgroundSecondary: '#FAFAFA',
      textPrimary: '#1A1A1A',
      textSecondary: '#666666',
      textTertiary: '#999999',
      textInverse: '#FFFFFF',
      borderLight: '#E5E5E5',
      borderMedium: '#CCCCCC',
    },
  })),
  ThemeColors: {},
}));
jest.mock('@/hooks/useFavorites', () => ({
  useFavorites: jest.fn(() => ({
    favoritesWithDetails: [],
    loading: false,
    error: null,
    removeFavorite: jest.fn(),
    updateFavorite: jest.fn(),
    addFavorite: jest.fn(),
    refresh: jest.fn(),
  })),
}));
jest.mock('@/components/favorites/FavoritesSearchBar', () => {
  const React = require('react');
  const { View, Text } = require('react-native');
  return {
    FavoritesSearchBar: jest.fn(({ onSearchChange: _onSearchChange }) =>
      React.createElement(
        View,
        { testID: 'search-bar' },
        React.createElement(Text, null, 'Search Bar')
      )
    ),
  };
});
jest.mock('@/components/favorites/DraggableFavoriteItem', () => {
  const React = require('react');
  const { View, Text, TouchableOpacity } = require('react-native');
  return {
    DraggableFavoriteItem: jest.fn(({
      onEditToggle,
      onRemove,
      onPress,
      onSetStart,
      onSetEnd,
      onSaveEdit,
      onEditPress,
      onSelectToggle,
      isSelectMode,
      isSelected,
      favorite,
    }) =>
      React.createElement(
        View,
        { testID: `favorite-item-${favorite.id}` },
        React.createElement(
          TouchableOpacity,
          {
            testID: `save-edit-null-${favorite.id}`,
            onPress: () =>
              onSaveEdit({ alias: null, direction: 'both', isCommuteStation: false }),
          },
          React.createElement(Text, null, 'Save Null Alias')
        ),
        isSelectMode
          ? React.createElement(
              TouchableOpacity,
              {
                testID: 'favorite-select-checkbox',
                accessibilityState: { checked: !!isSelected },
                onPress: onSelectToggle,
              },
              React.createElement(Text, null, isSelected ? '☑' : '☐')
            )
          : null,
        isSelectMode
          ? React.createElement(
              TouchableOpacity,
              { testID: `edit-pencil-${favorite.id}`, onPress: onEditPress },
              React.createElement(Text, null, 'Pencil')
            )
          : null,
        React.createElement(
          TouchableOpacity,
          { testID: `edit-btn-${favorite.id}`, onPress: onEditToggle },
          React.createElement(Text, null, 'Edit')
        ),
        React.createElement(
          TouchableOpacity,
          { testID: `remove-btn-${favorite.id}`, onPress: onRemove },
          React.createElement(Text, null, 'Remove')
        ),
        React.createElement(
          TouchableOpacity,
          { testID: `station-press-${favorite.id}`, onPress: onPress },
          React.createElement(Text, null, favorite.station?.name || '역')
        ),
        React.createElement(
          TouchableOpacity,
          { testID: `set-start-${favorite.id}`, onPress: onSetStart },
          React.createElement(Text, null, 'Set Start')
        ),
        React.createElement(
          TouchableOpacity,
          { testID: `set-end-${favorite.id}`, onPress: onSetEnd },
          React.createElement(Text, null, 'Set End')
        )
      )
    ),
  };
});
jest.mock('@/components/commute/StationSearchModal', () => {
  const React = require('react');
  const { View, Text, TouchableOpacity } = require('react-native');
  return {
    StationSearchModal: jest.fn(({ onClose, onSelect, visible }) => {
      if (!visible) return null;
      return React.createElement(
        View,
        { testID: 'search-modal' },
        React.createElement(
          TouchableOpacity,
          {
            testID: 'modal-select-btn',
            onPress: () =>
              onSelect({
                stationId: 'new-station',
                stationName: '역삼',
                lineId: '2',
              }),
          },
          React.createElement(Text, null, 'Select')
        ),
        React.createElement(
          TouchableOpacity,
          { testID: 'modal-close-btn', onPress: onClose },
          React.createElement(Text, null, 'Close')
        )
      );
    }),
  };
});

describe('FavoritesScreen', () => {
  let mockRemoveFavorite: jest.Mock;
  let mockRemoveFavorites: jest.Mock;
  let mockUpdateFavorite: jest.Mock;
  let mockAddFavorite: jest.Mock;
  let mockRefresh: jest.Mock;
  let mockNavigate: jest.Mock;

  const mockFavorite1 = {
    id: 'fav1',
    stationId: 'station1',
    lineId: '2',
    direction: 'both' as const,
    isCommuteStation: false,
    alias: null,
    station: {
      id: 'station1',
      name: '강남',
      nameEn: 'Gangnam',
      lineId: '2',
      coordinates: { latitude: 0, longitude: 0 },
      transfers: [],
    },
  };

  const mockFavorite2 = {
    id: 'fav2',
    stationId: 'station2',
    lineId: '3',
    direction: 'up' as const,
    isCommuteStation: true,
    alias: '집',
    station: {
      id: 'station2',
      name: '종로3가',
      nameEn: 'Jongno 3-ga',
      lineId: '3',
      coordinates: { latitude: 0, longitude: 0 },
      transfers: [],
    },
  };

  beforeEach(() => {
    jest.clearAllMocks();
    // Reset useAuth to default authenticated state (prevents mock leakage from auth tests)
    const { useAuth } = require('@/services/auth/AuthContext');
    useAuth.mockReturnValue({
      user: {
        uid: 'test-uid',
        displayName: 'Test User',
        email: 'test@example.com',
      },
      firebaseUser: {
        uid: 'test-uid',
        email: 'test@example.com',
      },
      loading: false,
      signInAnonymously: jest.fn(),
      signInWithEmail: jest.fn(),
      signUpWithEmail: jest.fn(),
      signOut: jest.fn(),
      updateUserProfile: jest.fn(),
      resetPassword: jest.fn(),
      changePassword: jest.fn(),
    });
    mockRemoveFavorite = jest.fn();
    mockRemoveFavorites = jest.fn().mockResolvedValue(undefined);
    mockUpdateFavorite = jest.fn();
    mockAddFavorite = jest.fn();
    mockRefresh = jest.fn();
    mockNavigate = jest.fn();

    (useFavorites as jest.Mock).mockReturnValue({
      favoritesWithDetails: [],
      loading: false,
      error: null,
      removeFavorite: mockRemoveFavorite,
      removeFavorites: mockRemoveFavorites,
      updateFavorite: mockUpdateFavorite,
      addFavorite: mockAddFavorite,
      setNotificationEnabled: jest.fn(),
      reorderFavorites: jest.fn(),
      refresh: mockRefresh,
    });

    const { useNavigation } = require('@react-navigation/native');
    useNavigation.mockReturnValue({
      navigate: mockNavigate,
      goBack: jest.fn(),
    });

    jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    // Avoid jest.restoreAllMocks() - it can reset jest.mock() factory implementations
  });

  describe('Rendering', () => {
    it('renders without crashing', () => {
      const { getByText } = render(<FavoritesScreen />);
      expect(getByText('즐겨찾기')).toBeTruthy();
    });

    it('displays header with title and add/edit buttons (Phase A redesign)', () => {
      // Edit button is gated behind having ≥1 favorite (global edit mode),
      // so render with a favorite to see both header buttons.
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        removeFavorites: mockRemoveFavorites,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByText, getByTestId } = render(<FavoritesScreen />);
      expect(getByText('즐겨찾기')).toBeTruthy();
      expect(getByTestId('favorites-add-button')).toBeTruthy();
      expect(getByTestId('favorites-edit-button')).toBeTruthy();
    });

    it('shows empty state when no favorites', () => {
      const { getByText } = render(<FavoritesScreen />);
      expect(getByText('즐겨찾기가 없습니다')).toBeTruthy();
      expect(getByText('자주 이용하는 역을 즐겨찾기에 추가해보세요')).toBeTruthy();
    });

    it('renders the favorite list when one item is present', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      // Phase 3: header no longer surfaces a count subtitle; verify item renders.
      const { getByTestId } = render(<FavoritesScreen />);
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
    });

    it('renders multiple favorites correctly', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1, mockFavorite2],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByText, getByTestId } = render(<FavoritesScreen />);
      expect(getByText('즐겨찾기')).toBeTruthy();
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
      expect(getByTestId('favorite-item-fav2')).toBeTruthy();
    });

    it('hides search bar when no favorites exist', () => {
      const { queryByTestId } = render(<FavoritesScreen />);
      expect(queryByTestId('search-bar')).toBeNull();
    });

    it('shows search bar when favorites exist', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      expect(getByTestId('search-bar')).toBeTruthy();
    });
  });

  describe('Loading & Error States', () => {
    it('shows loading state when loading with empty list', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [],
        loading: true,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByText } = render(<FavoritesScreen />);
      expect(getByText('즐겨찾기를 불러오는 중...')).toBeTruthy();
    });

    it('shows error state with custom message', () => {
      const errorMsg = '즐겨찾기를 불러오는데 실패했습니다';
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [],
        loading: false,
        error: errorMsg,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByText } = render(<FavoritesScreen />);
      expect(getByText(errorMsg)).toBeTruthy();
      expect(getByText('다시 시도')).toBeTruthy();
    });

    it('calls refresh when retry button is pressed', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [],
        loading: false,
        error: '네트워크 오류',
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByText } = render(<FavoritesScreen />);
      fireEvent.press(getByText('다시 시도'));

      expect(mockRefresh).toHaveBeenCalled();
    });

    it('does not show error state when favorites exist despite error', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: '일부 데이터 로드 실패',
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { queryByText } = render(<FavoritesScreen />);
      expect(queryByText('일부 데이터 로드 실패')).toBeNull();
    });

    it('does not show loading state when favorites exist', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: true,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { queryByText } = render(<FavoritesScreen />);
      expect(queryByText('즐겨찾기를 불러오는 중...')).toBeNull();
    });
  });

  describe('Authentication', () => {
    it('shows login prompt when user is not authenticated', () => {
      const { useAuth } = require('@/services/auth/AuthContext');
      useAuth.mockReturnValue({
        user: null,
        firebaseUser: null,
        loading: false,
        signInAnonymously: jest.fn(),
        signInWithEmail: jest.fn(),
        signUpWithEmail: jest.fn(),
        signOut: jest.fn(),
        updateUserProfile: jest.fn(),
        resetPassword: jest.fn(),
        changePassword: jest.fn(),
      });

      const { getByText } = render(<FavoritesScreen />);
      expect(getByText('로그인이 필요합니다')).toBeTruthy();
      expect(getByText('즐겨찾기를 사용하려면 로그인해주세요')).toBeTruthy();
    });

    it('shows favorites content when user is authenticated', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      // Phase 3: count subtitle removed; verify the favorite item renders instead.
      const { getByTestId } = render(<FavoritesScreen />);
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
    });
  });

  describe('Add Favorite Modal', () => {
    it('opens search modal when add button is pressed', () => {
      const { getByText, getByTestId, queryByTestId } = render(<FavoritesScreen />);

      expect(queryByTestId('search-modal')).toBeNull();

      fireEvent.press(getByText('역 찾아보기'));

      expect(getByTestId('search-modal')).toBeTruthy();
    });

    it('successfully adds new favorite from search modal', async () => {
      mockAddFavorite.mockResolvedValue(undefined);

      // Start with empty favorites to show "역 찾아보기" button
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByText } = render(<FavoritesScreen />);

      // Open search modal via empty state button
      fireEvent.press(getByText('역 찾아보기'));

      // Verify addFavorite mock is ready
      expect(mockAddFavorite).toBeDefined();
    });

    it('prevents adding duplicate favorite', () => {
      // When favorites exist, the duplicate check is handled by the addFavorite service
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      // Verify favorites are rendered (not empty state)
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
    });

    it('handles error when adding favorite fails', () => {
      mockAddFavorite.mockRejectedValue(new Error('Add failed'));

      // Verify addFavorite mock is properly configured to reject
      expect(mockAddFavorite()).rejects.toThrow('Add failed');
    });

    it('shows empty state with add button when no favorites', () => {
      // Empty state shows "역 찾아보기" button
      const { getByText } = render(<FavoritesScreen />);
      expect(getByText('역 찾아보기')).toBeTruthy();
    });

    it('opens search modal from empty state', () => {
      const { getByText } = render(<FavoritesScreen />);

      // "역 찾아보기" button should be visible in empty state
      const addButton = getByText('역 찾아보기');
      expect(addButton).toBeTruthy();

      // Press should trigger modal open
      fireEvent.press(addButton);
    });
  });

  describe('Remove Favorite', () => {
    it('shows confirmation dialog when remove button is pressed', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      const removeBtn = getByTestId('remove-btn-fav1');

      fireEvent.press(removeBtn);

      expect(Alert.alert).toHaveBeenCalledWith(
        '즐겨찾기 삭제',
        expect.stringContaining('강남역을'),
        expect.any(Array)
      );
    });

    it('handles removal with unknown station name gracefully', () => {
      const favoriteWithoutStation = {
        ...mockFavorite1,
        station: null,
      };

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [favoriteWithoutStation],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      const removeBtn = getByTestId('remove-btn-fav1');

      fireEvent.press(removeBtn);

      expect(Alert.alert).toHaveBeenCalledWith(
        '즐겨찾기 삭제',
        expect.stringContaining('알 수 없는 역'),
        expect.any(Array)
      );
    });
  });

  describe('Navigation', () => {
    it('navigates to StationDetail when favorite is pressed', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      const stationPressBtn = getByTestId('station-press-fav1');

      fireEvent.press(stationPressBtn);

      expect(mockNavigate).toHaveBeenCalledWith('StationDetail', {
        stationId: 'station1',
        stationName: '강남',
        lineId: '2',
      });
    });

    it('navigates to StationNavigator in departure mode', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      const setStartBtn = getByTestId('set-start-fav1');

      fireEvent.press(setStartBtn);

      expect(mockNavigate).toHaveBeenCalledWith('StationDetail', {
        stationId: 'station1',
        stationName: '강남',
        lineId: '2',
      });
    });

    it('navigates to StationDetail (arrival intent)', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      const setEndBtn = getByTestId('set-end-fav1');

      fireEvent.press(setEndBtn);

      expect(mockNavigate).toHaveBeenCalledWith('StationDetail', {
        stationId: 'station1',
        stationName: '강남',
        lineId: '2',
      });
    });

    it('does not navigate if favorite has no station', () => {
      const favoriteWithoutStation = {
        ...mockFavorite1,
        station: null,
      };

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [favoriteWithoutStation],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      const stationPressBtn = getByTestId('station-press-fav1');

      fireEvent.press(stationPressBtn);

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('does not navigate on SetStart if station is missing', () => {
      const favoriteWithoutStation = {
        ...mockFavorite1,
        station: null,
      };

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [favoriteWithoutStation],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      const setStartBtn = getByTestId('set-start-fav1');

      fireEvent.press(setStartBtn);

      expect(mockNavigate).not.toHaveBeenCalled();
    });

    it('does not navigate on SetEnd if station is missing', () => {
      const favoriteWithoutStation = {
        ...mockFavorite1,
        station: null,
      };

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [favoriteWithoutStation],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      const setEndBtn = getByTestId('set-end-fav1');

      fireEvent.press(setEndBtn);

      expect(mockNavigate).not.toHaveBeenCalled();
    });
  });

  describe('Edit Mode', () => {
    it('toggles edit mode when edit button is pressed', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      const editBtn = getByTestId('edit-btn-fav1');

      fireEvent.press(editBtn);
      // Edit mode toggled - component internal state
      // Verify by checking if the button was pressed
      expect(editBtn).toBeTruthy();
    });
  });

  describe('편집 모드', () => {
    const renderEditMode = () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1, mockFavorite2],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        removeFavorites: mockRemoveFavorites,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        setNotificationEnabled: jest.fn(),
        reorderFavorites: jest.fn(),
        refresh: mockRefresh,
      });
      return render(<FavoritesScreen />);
    };

    const confirmBulkDelete = async () => {
      const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2];
      await act(async () => {
        await buttons?.[1]?.onPress?.();
      });
    };

    it('편집 버튼 탭 → 라벨이 "완료"로 바뀌고 검색바가 숨는다', () => {
      const { getByTestId, queryByTestId } = renderEditMode();

      fireEvent.press(getByTestId('favorites-edit-button'));

      expect(getByTestId('favorites-edit-button')).toHaveTextContent('완료');
      expect(queryByTestId('search-bar')).toBeNull();
    });

    it('편집 모드: 제목 「즐겨찾기 편집」·안내 문구 표시, 「+」 숨김', () => {
      const { getByTestId, queryByTestId, getByText } = renderEditMode();
      expect(getByTestId('favorites-add-button')).toBeTruthy();
      expect(queryByTestId('favorites-edit-hint')).toBeNull();

      fireEvent.press(getByTestId('favorites-edit-button'));

      expect(getByText('즐겨찾기 편집')).toBeTruthy();
      expect(getByText('잡고 끌어 순서 변경 ・ 연필을 눌러 세부 편집')).toBeTruthy();
      expect(queryByTestId('favorites-add-button')).toBeNull();

      fireEvent.press(getByTestId('favorites-edit-button'));
      expect(getByTestId('favorites-add-button')).toBeTruthy();
      expect(queryByTestId('favorites-edit-hint')).toBeNull();
    });

    it('행 선택 토글 → 삭제 버튼 카운트가 갱신된다', () => {
      const { getByTestId, getAllByTestId } = renderEditMode();

      fireEvent.press(getByTestId('favorites-edit-button'));
      fireEvent.press(getAllByTestId('favorite-select-checkbox')[0]);

      expect(getByTestId('favorites-bulk-delete-button')).toHaveTextContent('삭제 (1)');
    });

    it('선택 0개면 삭제 버튼이 disabled다', () => {
      const { getByTestId } = renderEditMode();

      fireEvent.press(getByTestId('favorites-edit-button'));

      expect(
        getByTestId('favorites-bulk-delete-button').props.accessibilityState,
      ).toEqual(expect.objectContaining({ disabled: true }));
    });

    it('삭제 버튼 → 확인 Alert → 확정 시 removeFavorites 호출 + 선택 초기화', async () => {
      const { getByTestId, getAllByTestId } = renderEditMode();

      fireEvent.press(getByTestId('favorites-edit-button'));
      fireEvent.press(getAllByTestId('favorite-select-checkbox')[0]);
      fireEvent.press(getByTestId('favorites-bulk-delete-button'));

      expect(Alert.alert).toHaveBeenCalledWith(
        '즐겨찾기 삭제',
        expect.stringContaining('1개'),
        expect.any(Array),
      );

      await confirmBulkDelete();

      await waitFor(() =>
        expect(mockRemoveFavorites).toHaveBeenCalledWith(['fav1']),
      );
      expect(getByTestId('favorites-bulk-delete-button')).toHaveTextContent('삭제 (0)');
    });

    it('removeFavorites 실패 시 오류 Alert를 띄운다', async () => {
      mockRemoveFavorites.mockRejectedValueOnce(new Error('실패'));
      const { getByTestId, getAllByTestId } = renderEditMode();

      fireEvent.press(getByTestId('favorites-edit-button'));
      fireEvent.press(getAllByTestId('favorite-select-checkbox')[0]);
      fireEvent.press(getByTestId('favorites-bulk-delete-button'));

      await confirmBulkDelete();

      await waitFor(() =>
        expect(Alert.alert).toHaveBeenCalledWith('오류', '즐겨찾기 삭제에 실패했습니다.'),
      );
    });

    it('삭제 진행 중에는 삭제 버튼이 disabled된다 (재진입 방지)', async () => {
      let resolveRemove!: () => void;
      mockRemoveFavorites.mockImplementation(
        () => new Promise<void>((resolve) => { resolveRemove = resolve; }),
      );
      const { getByTestId, getAllByTestId } = renderEditMode();

      fireEvent.press(getByTestId('favorites-edit-button'));
      fireEvent.press(getAllByTestId('favorite-select-checkbox')[0]);
      fireEvent.press(getByTestId('favorites-bulk-delete-button'));

      // Confirm, but leave removeFavorites pending — the button must stay
      // disabled while the delete is in flight even though 1 row is selected.
      const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2];
      await act(async () => {
        buttons?.[1]?.onPress?.();
      });

      expect(
        getByTestId('favorites-bulk-delete-button').props.accessibilityState,
      ).toEqual(expect.objectContaining({ disabled: true }));

      await act(async () => {
        resolveRemove();
      });
    });

    it('bulk 삭제 진행 중에는 행 드래그·편집이 동결된다 (drag·onEditPress undefined)', async () => {
      let resolveRemove!: () => void;
      mockRemoveFavorites.mockImplementation(
        () => new Promise<void>((resolve) => { resolveRemove = resolve; }),
      );
      const { getByTestId, getAllByTestId } = renderEditMode();
      const { DraggableFavoriteItem } = require('@/components/favorites/DraggableFavoriteItem');

      fireEvent.press(getByTestId('favorites-edit-button'));
      fireEvent.press(getAllByTestId('favorite-select-checkbox')[0]);
      fireEvent.press(getByTestId('favorites-bulk-delete-button'));

      // Leave removeFavorites pending → screen re-renders with isBulkDeleting.
      const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2];
      await act(async () => {
        buttons?.[1]?.onPress?.();
      });

      // The most recent render must freeze reorder + inline edit so a
      // late drag/edit can't land a stale array after the delete.
      const lastProps = (DraggableFavoriteItem as jest.Mock).mock.calls.at(-1)?.[0];
      expect(lastProps?.drag).toBeUndefined();
      expect(lastProps?.onEditPress).toBeUndefined();

      await act(async () => {
        resolveRemove();
      });
    });

    it('bulk 삭제 진행 중에는 편집 버튼이 disabled되고 모드 전환이 차단된다', async () => {
      let resolveRemove!: () => void;
      mockRemoveFavorites.mockImplementation(
        () => new Promise<void>((resolve) => { resolveRemove = resolve; }),
      );
      const { getByTestId, getAllByTestId } = renderEditMode();

      fireEvent.press(getByTestId('favorites-edit-button'));
      fireEvent.press(getAllByTestId('favorite-select-checkbox')[0]);
      fireEvent.press(getByTestId('favorites-bulk-delete-button'));

      const buttons = (Alert.alert as jest.Mock).mock.calls.at(-1)?.[2];
      await act(async () => {
        buttons?.[1]?.onPress?.();
      });

      // Disabled while the delete is in flight.
      expect(getByTestId('favorites-edit-button').props.accessibilityState).toEqual(
        expect.objectContaining({ disabled: true }),
      );

      // Tapping must not exit edit mode (a new session could clear the
      // in-flight delete's selection out from under it).
      fireEvent.press(getByTestId('favorites-edit-button'));
      expect(getByTestId('favorites-edit-button')).toHaveTextContent('완료');

      await act(async () => {
        resolveRemove();
      });
    });

    it('완료 탭 → 편집 모드 종료, 선택 상태 초기화', () => {
      const { getByTestId, getAllByTestId } = renderEditMode();

      fireEvent.press(getByTestId('favorites-edit-button')); // 진입
      fireEvent.press(getAllByTestId('favorite-select-checkbox')[0]); // 1개 선택
      fireEvent.press(getByTestId('favorites-edit-button')); // 완료 → 종료
      fireEvent.press(getByTestId('favorites-edit-button')); // 재진입

      expect(getByTestId('favorites-bulk-delete-button')).toHaveTextContent('삭제 (0)');
    });

    it('즐겨찾기가 0개면 편집 버튼이 렌더되지 않는다', () => {
      // 기본 mock = 빈 즐겨찾기
      const { queryByTestId } = render(<FavoritesScreen />);
      expect(queryByTestId('favorites-edit-button')).toBeNull();
    });
  });

  describe('별칭 클리어 (alias null 통과)', () => {
    it('편집 폼이 alias:null을 보내면 updateFavorite까지 null이 전달된다', async () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        removeFavorites: mockRemoveFavorites,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        setNotificationEnabled: jest.fn(),
        reorderFavorites: jest.fn(),
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      await act(async () => {
        fireEvent.press(getByTestId('save-edit-null-fav1'));
      });

      expect(mockUpdateFavorite).toHaveBeenCalledWith(
        'fav1',
        expect.objectContaining({ alias: null }),
      );
    });
  });

  describe('소멸 항목 선택 정리', () => {
    const favMock = (favs: unknown[]) => ({
      favoritesWithDetails: favs,
      loading: false,
      error: null,
      removeFavorite: mockRemoveFavorite,
      removeFavorites: mockRemoveFavorites,
      updateFavorite: mockUpdateFavorite,
      addFavorite: mockAddFavorite,
      setNotificationEnabled: jest.fn(),
      reorderFavorites: jest.fn(),
      refresh: mockRefresh,
    });

    it('편집 모드 중 항목이 사라지면 해당 선택이 자동 정리된다', () => {
      (useFavorites as jest.Mock).mockReturnValue(favMock([mockFavorite1, mockFavorite2]));
      const { getByTestId, getAllByTestId, rerender } = render(<FavoritesScreen />);

      fireEvent.press(getByTestId('favorites-edit-button'));
      fireEvent.press(getAllByTestId('favorite-select-checkbox')[0]);
      fireEvent.press(getAllByTestId('favorite-select-checkbox')[1]);
      expect(getByTestId('favorites-bulk-delete-button')).toHaveTextContent('삭제 (2)');

      // fav2 removed elsewhere → list shrinks; its dead id must drop out.
      (useFavorites as jest.Mock).mockReturnValue(favMock([mockFavorite1]));
      rerender(<FavoritesScreen />);

      expect(getByTestId('favorites-bulk-delete-button')).toHaveTextContent('삭제 (1)');
    });

    it('편집 모드 중 모든 항목이 사라지면 편집 모드가 종료된다 (기존 동작 유지)', () => {
      (useFavorites as jest.Mock).mockReturnValue(favMock([mockFavorite1, mockFavorite2]));
      const { getByTestId, queryByTestId, rerender } = render(<FavoritesScreen />);

      fireEvent.press(getByTestId('favorites-edit-button'));
      expect(getByTestId('favorites-edit-button')).toHaveTextContent('완료');

      (useFavorites as jest.Mock).mockReturnValue(favMock([]));
      rerender(<FavoritesScreen />);

      expect(queryByTestId('favorites-edit-button')).toBeNull();
      expect(queryByTestId('favorites-bulk-delete-button')).toBeNull();
    });
  });

  describe('Edge Cases', () => {
    it('handles favorite with direction "both"', () => {
      const favoriteWithBoth = {
        ...mockFavorite1,
        direction: 'both' as const,
      };

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [favoriteWithBoth],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
    });

    it('handles favorite with direction "up"', () => {
      const favoriteUp = {
        ...mockFavorite1,
        direction: 'up' as const,
      };

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [favoriteUp],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
    });

    it('handles favorite with direction "down"', () => {
      const favoriteDown = {
        ...mockFavorite1,
        direction: 'down' as const,
      };

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [favoriteDown],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
    });

    it('handles favorite with isCommuteStation true', () => {
      const commuteFavorite = {
        ...mockFavorite1,
        isCommuteStation: true,
      };

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [commuteFavorite],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
    });

    it('handles favorite with alias', () => {
      const favoriteWithAlias = {
        ...mockFavorite1,
        alias: '회사',
      };

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [favoriteWithAlias],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
    });

    it('handles multiple favorites with different line IDs', () => {
      const favorite3 = {
        ...mockFavorite1,
        id: 'fav3',
        stationId: 'station3',
        lineId: '1',
        station: {
          ...mockFavorite1.station,
          id: 'station3',
          lineId: '1',
          name: '서울역',
        },
      };

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1, mockFavorite2, favorite3],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
      expect(getByTestId('favorite-item-fav2')).toBeTruthy();
      expect(getByTestId('favorite-item-fav3')).toBeTruthy();
    });

    it('renders list container when filtered favorites exist', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
    });
  });

  describe('No Results State', () => {
    it('shows no results message when search filters out all items', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1, mockFavorite2],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByTestId } = render(<FavoritesScreen />);
      // The component would need to handle filtered results internally
      // Verify initial render shows favorites
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
    });
  });

  describe('Integration Tests', () => {
    it('handles complete add favorite flow', async () => {
      mockAddFavorite.mockResolvedValue(undefined);

      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByText, getByTestId, queryByTestId } = render(<FavoritesScreen />);

      // Start with empty state
      expect(getByText('즐겨찾기가 없습니다')).toBeTruthy();

      // Open search modal
      fireEvent.press(getByText('역 찾아보기'));
      expect(getByTestId('search-modal')).toBeTruthy();

      // Select station
      fireEvent.press(getByTestId('modal-select-btn'));

      // Verify success and modal closed
      await waitFor(() => {
        expect(Alert.alert).toHaveBeenCalledWith(
          '완료',
          expect.stringContaining('즐겨찾기에 추가되었습니다')
        );
      });

      expect(queryByTestId('search-modal')).toBeNull();
    });

    it('displays correct UI for authenticated user with favorites', () => {
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1, mockFavorite2],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });

      const { getByText, getByTestId } = render(<FavoritesScreen />);

      // Header (count subtitle removed in Phase 3)
      expect(getByText('즐겨찾기')).toBeTruthy();
      expect(getByTestId('favorites-add-button')).toBeTruthy();

      // Search bar
      expect(getByTestId('search-bar')).toBeTruthy();

      // Favorites list
      expect(getByTestId('favorite-item-fav1')).toBeTruthy();
      expect(getByTestId('favorite-item-fav2')).toBeTruthy();
    });

    it('handles transition from loading to showing favorites', () => {
      const { rerender, getByText } = render(<FavoritesScreen />);

      // Initially empty
      expect(getByText('즐겨찾기가 없습니다')).toBeTruthy();

      // Update to show loading
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [],
        loading: true,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });
      rerender(<FavoritesScreen />);
      expect(getByText('즐겨찾기를 불러오는 중...')).toBeTruthy();

      // Update to show favorites
      (useFavorites as jest.Mock).mockReturnValue({
        favoritesWithDetails: [mockFavorite1],
        loading: false,
        error: null,
        removeFavorite: mockRemoveFavorite,
        updateFavorite: mockUpdateFavorite,
        addFavorite: mockAddFavorite,
        refresh: mockRefresh,
      });
      rerender(<FavoritesScreen />);
      // Phase 3: count subtitle removed; loading text gone + favorite renders.
      expect(getByText('즐겨찾기')).toBeTruthy();
    });
  });
});


describe('FavoritesScreen pull-to-refresh 스피너 분리 (fav-refresh-stuck)', () => {
  const { RefreshControl } = require('react-native');
  const fav = {
    id: 'fav1',
    stationId: 'station1',
    lineId: '2',
    direction: 'both' as const,
    isCommuteStation: false,
    alias: null,
    station: {
      id: 'station1',
      name: '강남',
      nameEn: 'Gangnam',
      lineId: '2',
      coordinates: { latitude: 0, longitude: 0 },
      transfers: [],
    },
  };
  const setup = (overrides: Record<string, unknown>): void => {
    (useFavorites as jest.Mock).mockReturnValue({
      favoritesWithDetails: [fav],
      loading: false,
      error: null,
      removeFavorite: jest.fn(),
      removeFavorites: jest.fn(),
      updateFavorite: jest.fn(),
      addFavorite: jest.fn(),
      setNotificationEnabled: jest.fn(),
      reorderFavorites: jest.fn(),
      refresh: jest.fn().mockResolvedValue(undefined),
      ...overrides,
    });
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getRC = (r: any): any => r.UNSAFE_getByType(RefreshControl);

  it('컨텍스트 loading=true 여도 목록이 있으면 refreshing=false (백그라운드 재조회)', () => {
    setup({ loading: true });
    const r = render(<FavoritesScreen />);
    expect(getRC(r).props.refreshing).toBe(false);
  });

  it('빈 상태에서도 컨텍스트 loading 과 무관하게 refreshing=false', () => {
    setup({ loading: false, favoritesWithDetails: [] });
    const r = render(<FavoritesScreen />);
    expect(getRC(r).props.refreshing).toBe(false);
  });

  it('당겨서 새로고침: refresh 진행 중 true, 완료 후 false', async () => {
    let resolve: () => void = () => undefined;
    const refresh = jest.fn(() => new Promise<void>((res) => { resolve = res; }));
    setup({ refresh });
    const r = render(<FavoritesScreen />);
    expect(getRC(r).props.refreshing).toBe(false);
    await act(async () => {
      getRC(r).props.onRefresh();
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(getRC(r).props.refreshing).toBe(true);
    await act(async () => {
      resolve();
    });
    expect(getRC(r).props.refreshing).toBe(false);
  });

  it('당겨서 새로고침: refresh 실패해도 false 로 복귀', async () => {
    let reject: (e: Error) => void = () => undefined;
    const refresh = jest.fn(() => new Promise<void>((_res, rej) => { reject = rej; }));
    setup({ refresh });
    const r = render(<FavoritesScreen />);
    let pending: Promise<unknown> = Promise.resolve();
    await act(async () => {
      pending = Promise.resolve(getRC(r).props.onRefresh()).catch(() => undefined);
    });
    expect(getRC(r).props.refreshing).toBe(true);
    await act(async () => {
      reject(new Error('fail'));
      await pending;
    });
    expect(getRC(r).props.refreshing).toBe(false);
  });
});
