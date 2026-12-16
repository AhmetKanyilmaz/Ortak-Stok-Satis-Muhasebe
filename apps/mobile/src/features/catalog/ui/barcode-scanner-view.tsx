import type { AudioPlayer } from 'expo-audio';
import { type BarcodeScanningResult, type BarcodeType, CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, View } from 'react-native';

import {
  type BarcodeInputSource,
  BarcodeScanDebouncer,
  normalizeBarcode,
  SUPPORTED_BARCODE_SYMBOLOGIES,
} from '@/features/catalog/domain/barcode';
import { Button } from '@/shared/ui/button';
import { Text } from '@/shared/ui/text';
import { TextField } from '@/shared/ui/text-field';

const SCAN_BEEP_ASSET = require('../../../../assets/sounds/beep.wav') as number;

export interface BarcodeScannerViewProps {
  readonly onBarcodeAccepted: (canonicalBarcode: string, source: BarcodeInputSource) => void;
  readonly isPaused?: boolean;
  readonly helperText?: string;
}

const CAMERA_BARCODE_TYPES: BarcodeType[] = [...SUPPORTED_BARCODE_SYMBOLOGIES];

function mapExpoBarcodeType(rawType: string): BarcodeInputSource {
  switch (rawType) {
    case 'ean13':
    case 'ean8':
    case 'upc_a':
    case 'upc_e':
    case 'code128':
      return rawType;
    default:
      return 'manual';
  }
}

/**
 * Reusable Expo Camera barcode scanner with:
 *  - EAN-13, EAN-8, UPC-A, UPC-E, Code 128 support
 *  - AppState permission re-check
 *  - Duplicate-scan debounce (900ms cooldown)
 *  - Graceful denied-permission fallback + manual barcode entry
 */
export function BarcodeScannerView({
  onBarcodeAccepted,
  isPaused = false,
  helperText = 'Barkodu kamera çerçevesinin içine hizalayın veya manuel girin.',
}: BarcodeScannerViewProps) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [manualCode, setManualCode] = useState('');
  const [scanError, setScanError] = useState<string | null>(null);
  const debouncerRef = useRef<BarcodeScanDebouncer>(new BarcodeScanDebouncer(900));
  const beepPlayerRef = useRef<AudioPlayer | null>(null);

  useEffect(() => {
    let active = true;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const expoAudio = require('expo-audio') as {
        createAudioPlayer?: (source: number) => AudioPlayer;
      };
      if (active && typeof expoAudio.createAudioPlayer === 'function') {
        beepPlayerRef.current = expoAudio.createAudioPlayer(SCAN_BEEP_ASSET);
      }
    } catch {
      // Fail silently if audio hardware/native module is unavailable
    }
    return () => {
      active = false;
      try {
        beepPlayerRef.current?.release();
      } catch {
        // Ignore cleanup errors
      }
      beepPlayerRef.current = null;
    };
  }, []);

  const triggerScanFeedback = useCallback(() => {
    try {
      const player = beepPlayerRef.current;
      if (player) {
        void player.seekTo(0);
        player.play();
      }
    } catch {
      // Fail silently if audio hardware is unavailable
    }
    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      // Fail silently if haptics are unavailable
    }
  }, []);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void getPermission();
      }
    });
    return () => {
      subscription.remove();
    };
  }, [getPermission]);

  useEffect(() => {
    debouncerRef.current.setProcessing(isPaused);
  }, [isPaused]);

  const handleBarcodeScanned = useCallback(
    (result: BarcodeScanningResult) => {
      if (isPaused) {
        return;
      }
      const source = mapExpoBarcodeType(result.type);
      try {
        const normalized = normalizeBarcode(result.data, source);
        if (!debouncerRef.current.shouldAccept(normalized.canonical)) {
          return;
        }
        setScanError(null);
        triggerScanFeedback();
        onBarcodeAccepted(normalized.canonical, normalized.symbology);
      } catch (error) {
        setScanError(error instanceof Error ? error.message : 'Barkod okunamadı.');
      }
    },
    [isPaused, onBarcodeAccepted, triggerScanFeedback],
  );

  const handleManualSubmit = useCallback(() => {
    try {
      const normalized = normalizeBarcode(manualCode, 'manual');
      setScanError(null);
      onBarcodeAccepted(normalized.canonical, normalized.symbology);
    } catch (error) {
      setScanError(error instanceof Error ? error.message : 'Geçersiz barkod.');
    }
  }, [manualCode, onBarcodeAccepted]);

  const barcodeSettings = useMemo(
    () => ({
      barcodeTypes: CAMERA_BARCODE_TYPES,
    }),
    [],
  );

  const permissionGranted = permission?.granted === true;
  const canAskAgain = permission?.canAskAgain !== false;

  return (
    <View className="gap-4">
      {permissionGranted ? (
        <View className="overflow-hidden rounded-lg border border-border bg-surface-raised">
          <View className="h-64 w-full">
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={barcodeSettings}
              onBarcodeScanned={isPaused ? undefined : handleBarcodeScanned}
            />
          </View>
          <View className="border-t border-border px-4 py-3">
            <Text variant="caption" muted>
              {helperText}
            </Text>
          </View>
        </View>
      ) : (
        <View className="rounded-md border border-border bg-surface-raised p-4">
          <Text variant="heading" className="mb-1">
            Kamera izni gerekli
          </Text>
          <Text variant="body" muted className="mb-4">
            Barkodları kamerayla hızlıca okutabilmek için kamera izni vermeniz gerekir. Dilerseniz
            aşağıdan barkodu elle de girebilirsiniz.
          </Text>
          {canAskAgain ? (
            <Button
              label="Kamera İzni Ver"
              variant="primary"
              onPress={() => {
                void requestPermission();
              }}
            />
          ) : (
            <Button
              label="Uygulama Ayarlarını Aç"
              variant="secondary"
              onPress={() => {
                void Linking.openSettings();
              }}
            />
          )}
        </View>
      )}

      {scanError ? (
        <View
          accessibilityRole="alert"
          className="rounded-md border border-danger bg-surface-raised p-3">
          <Text variant="label" className="text-danger">
            {scanError}
          </Text>
        </View>
      ) : null}

      <View className="rounded-md border border-border bg-surface-raised p-4">
        <Text variant="heading" className="mb-2">
          Manuel barkod girişi
        </Text>
        <TextField
          label="Barkod numarası"
          placeholder="Örn. 8690000000018"
          keyboardType="default"
          autoCapitalize="none"
          autoCorrect={false}
          value={manualCode}
          onChangeText={setManualCode}
          onSubmitEditing={handleManualSubmit}
        />
        <Button label="Barkodu Kullan" variant="secondary" onPress={handleManualSubmit} />
      </View>
    </View>
  );
}
