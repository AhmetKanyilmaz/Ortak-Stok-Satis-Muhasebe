import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAuthSession } from '@/features/auth';
import {
  AI_TOOL_LABELS_TR,
  type AiChatMessage,
  QUICK_QUESTIONS_TR,
} from '@/features/ai/domain/entities';
import { useAiGateway } from '@/features/ai/ui/ai-provider';
import { createUuidV7 } from '@/shared/domain/ids';
import { Button } from '@/shared/ui/button';
import { EmptyState } from '@/shared/ui/empty-state';
import { Screen } from '@/shared/ui/screen';
import { Text } from '@/shared/ui/text';

const ORTAK_MASCOT = require('../../../../assets/images/ortak-mascot.png') as number;

function currentTimestampMs(): number {
  return Date.now();
}

export function AiAssistantScreen() {
  const insets = useSafeAreaInsets();
  const activeOrganizationId = useAuthSession((s) => s.activeOrganizationId);
  const aiGateway = useAiGateway();

  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [questionInput, setQuestionInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [expandedToolMsgIds, setExpandedToolMsgIds] = useState<Record<string, boolean>>({});

  const sendQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (!activeOrganizationId || !trimmed || isLoading) {
      return;
    }

    const userMsg: AiChatMessage = {
      id: createUuidV7(),
      role: 'user',
      text: trimmed,
      createdAt: currentTimestampMs(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setQuestionInput('');
    setErrorMessage(null);
    setIsLoading(true);

    try {
      const reply = await aiGateway.askQuestion({
        organizationId: activeOrganizationId,
        question: trimmed,
      });

      const assistantMsg: AiChatMessage = {
        id: createUuidV7(),
        role: 'assistant',
        text: reply.answer,
        toolsUsed: reply.toolsUsed,
        provider: reply.provider,
        isMock: reply.isMock,
        isLocalFallback: reply.isLocalFallback ?? reply.mode === 'local_fallback',
        createdAt: currentTimestampMs(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'AI Asistanına şu anda ulaşılamıyor. Lütfen bağlantınızı kontrol edin.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  if (!activeOrganizationId) {
    return (
      <Screen title="Ortak Asistan" subtitle="İşletme verilerinize göre akıllı özet">
        <EmptyState
          title="Aktif işletme yok"
          description="Ortak Asistanı kullanmak için önce bir işletme seçin."
        />
      </Screen>
    );
  }

  return (
    <Screen
      title="Ortak Asistan"
      subtitle="Satış, stok ve tedarikçi sorularını yanıtlar"
      scroll={false}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 0}>
        <View className="mb-3 flex-row items-center gap-3 rounded-lg border border-border bg-surface-raised p-3">
          <Image
            source={ORTAK_MASCOT}
            accessibilityLabel="Ortak Asistan maskotu"
            className="h-12 w-12 rounded-full border border-border"
            resizeMode="cover"
          />
          <View className="flex-1">
            <Text variant="label" className="font-semibold">
              Ortak Asistan
            </Text>
            <Text variant="caption" muted>
              Doğrulanmış kasa, stok ve satış verilerinizi anlık yorumlar.
            </Text>
          </View>
        </View>
        <View className="mb-3">
          <Text variant="caption" muted className="mb-2">
            Hızlı Sorular
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8, paddingRight: 16 }}>
            {QUICK_QUESTIONS_TR.map((q) => (
              <Pressable
                key={q}
                accessibilityRole="button"
                disabled={isLoading}
                onPress={() => {
                  void sendQuestion(q);
                }}
                className="rounded-full border border-border bg-surface-raised px-3.5 py-2">
                <Text variant="caption" className="font-semibold text-primary">
                  {q}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

      {errorMessage ? (
        <View
          accessibilityRole="alert"
          className="mb-3 rounded-md border border-danger bg-surface-raised p-3">
          <Text variant="caption" className="text-danger">
            {errorMessage}
          </Text>
        </View>
      ) : null}

      <ScrollView className="flex-1" contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
        {messages.length === 0 ? (
          <View className="items-center rounded-xl border border-border bg-surface-raised p-5">
            <Image
              source={ORTAK_MASCOT}
              accessibilityLabel="Ortak Asistan"
              className="mb-3 h-24 w-24 rounded-full border border-border"
              resizeMode="cover"
            />
            <Text variant="heading" className="mb-1 text-center">
              Merhaba! Ben Ortak Asistan
            </Text>
            <Text variant="body" muted className="text-center">
              Yukarıdaki hızlı sorulardan birini seçin veya kendi iş sorunuzu yazın. Tüm rakamlar
              doğrulanmış işletme verilerinizden alınır.
            </Text>
          </View>
        ) : (
          messages.map((msg) => {
            const isUser = msg.role === 'user';
            const showTools = Boolean(expandedToolMsgIds[msg.id]);

            return (
              <View
                key={msg.id}
                className={`max-w-[92%] flex-row items-start gap-2 ${
                  isUser ? 'self-end' : 'self-start'
                }`}>
                {!isUser ? (
                  <Image
                    source={ORTAK_MASCOT}
                    accessibilityLabel="Ortak Asistan avatarı"
                    className="mt-1 h-8 w-8 rounded-full border border-border"
                    resizeMode="cover"
                  />
                ) : null}
                <View
                  className={`flex-1 rounded-xl border p-3.5 ${
                    isUser
                      ? 'border-primary bg-primary'
                      : 'border-border bg-surface-raised'
                  }`}>
                <Text
                  variant="body"
                  className={isUser ? 'text-primary-contrast' : 'text-content'}>
                  {msg.text}
                </Text>

                {!isUser ? (
                  <View className="mt-2.5 gap-1.5 border-t border-border pt-2">
                    <View className="flex-row flex-wrap items-center gap-2">
                      {msg.isLocalFallback ? (
                        <View className="rounded-sm bg-warning/20 px-2 py-0.5">
                          <Text variant="caption" className="font-semibold text-warning">
                            Yerel Veri Özeti (Çevrimdışı / Sunucu Bağlı Değil)
                          </Text>
                        </View>
                      ) : msg.isMock ? (
                        <View className="rounded-sm bg-warning/20 px-2 py-0.5">
                          <Text variant="caption" className="font-semibold text-warning">
                            Test Modu (Canlı LLM bağlı değil)
                          </Text>
                        </View>
                      ) : (
                        <View className="rounded-sm bg-success/20 px-2 py-0.5">
                          <Text variant="caption" className="font-semibold text-success">
                            {`Sağlayıcı: ${msg.provider ?? 'ai'}`}
                          </Text>
                        </View>
                      )}

                      {msg.toolsUsed && msg.toolsUsed.length > 0 ? (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setExpandedToolMsgIds((prev) => ({
                              ...prev,
                              [msg.id]: !prev[msg.id],
                            }));
                          }}>
                          <Text variant="caption" className="font-semibold text-primary">
                            {showTools
                              ? 'Kaynakları gizle'
                              : `Kaynaklar (${msg.toolsUsed.length})`}
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>

                    {showTools && msg.toolsUsed ? (
                      <View className="flex-row flex-wrap gap-1.5 pt-1">
                        {msg.toolsUsed.map((tool) => (
                          <View
                            key={tool}
                            className="rounded-sm border border-border bg-surface px-2 py-0.5">
                            <Text variant="caption" muted>
                              {AI_TOOL_LABELS_TR[tool]}
                            </Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </View>
                ) : null}
                </View>
              </View>
            );
          })
        )}

        {isLoading ? (
          <View className="flex-row items-center gap-2 self-start rounded-xl border border-border bg-surface-raised px-4 py-3">
            <ActivityIndicator size="small" />
            <Text variant="caption" muted>
              İşletme verileri analiz ediliyor...
            </Text>
          </View>
        ) : null}
      </ScrollView>

      <View
        style={{ paddingBottom: Math.max(12, insets.bottom + 8) }}
        className="mt-2 flex-row items-center gap-2 border-t border-border bg-surface pt-3">
        <TextInput
          accessibilityLabel="Ortak Asistana soru sor"
          placeholder="Örn. Bugün ne kadar kazandım?"
          value={questionInput}
          onChangeText={setQuestionInput}
          editable={!isLoading}
          maxLength={500}
          className="min-h-[48px] flex-1 rounded-md border border-border bg-surface-raised px-3 text-body text-content placeholder:text-content-muted"
        />
        <Button
          label="Sor"
          variant="primary"
          disabled={isLoading || !questionInput.trim()}
          onPress={() => {
            void sendQuestion(questionInput);
          }}
        />
      </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
