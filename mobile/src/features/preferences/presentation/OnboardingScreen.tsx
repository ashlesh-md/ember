import { useState } from 'react';
import { KeyboardAvoidingView, Linking, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AuroraBackground } from '@/shared/ui/components/AuroraBackground';
import { Orb } from '@/shared/ui/components/Orb';
import { haptics } from '@/shared/ui/haptics';
import { useT } from '@/shared/i18n';
import { Entrance } from '@/shared/ui/motion/Entrance';
import { colors, font, radius, spacing } from '@/shared/ui/theme';

import { HELPLINE_DIRECTORY, WhatEmberIs } from './components/WhatEmberIs';
import { usePreferences } from './hooks';
import { LanguagePicker, PrimaryButton, shared, ToggleRow } from './components/ui';
import { usePreferencesModule } from './PreferencesModuleContext';

type Step = 'welcome' | 'age' | 'about' | 'choices';
const STEPS: Step[] = ['welcome', 'age', 'about', 'choices'];

/** First launch only (UX spec 3.1): welcome, age check, what Ember is, two choices. */
export function OnboardingScreen() {
  const [step, setStep] = useState<Step>('welcome');
  const next = () => setStep(STEPS[STEPS.indexOf(step) + 1] ?? 'choices');
  const t = useT();

  return (
    <View style={styles.screen}>
      <AuroraBackground tints={[colors.primary, '#9B7BFF']} intensity={0.6} />
      <SafeAreaView style={styles.flex}>
        <View
          style={styles.progress}
          accessibilityLabel={t('onboarding.step', { n: STEPS.indexOf(step) + 1, total: STEPS.length })}
        >
          {STEPS.map((s) => (
            <View key={s} style={[styles.dot, s === step && styles.dotActive]} />
          ))}
        </View>
        <KeyboardAvoidingView style={styles.flex} behavior="padding">
          {step === 'welcome' ? <Welcome onNext={next} /> : null}
          {step === 'age' ? <AgeStep onAdult={next} /> : null}
          {step === 'about' ? <AboutStep onNext={next} /> : null}
          {step === 'choices' ? <ChoicesStep /> : null}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

function Welcome({ onNext }: { onNext: () => void }) {
  const t = useT();
  const { service } = usePreferencesModule();
  const { language } = usePreferences();
  return (
    <Entrance variant="deal" style={styles.step}>
      <View style={styles.center}>
        <Orb emoji="✨" color={colors.primary} size={120} />
        <Text style={[shared.title, styles.centerText]}>Ember</Text>
        <Text style={[shared.body, styles.centerText]}>{t('onboarding.tagline')}</Text>
      </View>
      <View style={styles.block}>
        <LanguagePicker value={language} onChange={(l) => service.setLanguage(l)} />
        <PrimaryButton label={t('onboarding.getStarted')} onPress={onNext} />
      </View>
    </Entrance>
  );
}

function AgeStep({ onAdult }: { onAdult: () => void }) {
  const { service } = usePreferencesModule();
  const t = useT();
  const [day, setDay] = useState('');
  const [month, setMonth] = useState('');
  const [year, setYear] = useState('');
  const [error, setError] = useState(false);
  const complete = day.length > 0 && month.length > 0 && year.length === 4;

  const submit = () => {
    const result = service.submitAge({ day: Number(day), month: Number(month), year: Number(year) });
    if (result === 'adult') return onAdult();
    if (result === 'invalid') {
      haptics.error();
      setError(true);
    }
    // 'minor' and 'locked' switch the whole app to the under-18 screen through the entry gate.
  };

  return (
    <Entrance variant="fromRight" style={styles.step}>
      <View style={styles.block}>
        <Text style={shared.title}>{t('onboarding.bornTitle')}</Text>
        <Text style={shared.body}>{t('onboarding.bornBody')}</Text>
        <View style={styles.dateRow}>
          <DateField
            label={t('onboarding.day')}
            a11y={t('onboarding.birthDay')}
            value={day}
            onChange={setDay}
            maxLength={2}
            placeholder={t('onboarding.dayPlaceholder')}
          />
          <DateField
            label={t('onboarding.month')}
            a11y={t('onboarding.birthMonth')}
            value={month}
            onChange={setMonth}
            maxLength={2}
            placeholder={t('onboarding.monthPlaceholder')}
          />
          <DateField
            label={t('onboarding.year')}
            a11y={t('onboarding.birthYear')}
            value={year}
            onChange={setYear}
            maxLength={4}
            placeholder={t('onboarding.yearPlaceholder')}
            wide
          />
        </View>
        {error ? (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            {t('onboarding.badDate')}
          </Text>
        ) : null}
      </View>
      <PrimaryButton label={t('onboarding.continue')} onPress={submit} disabled={!complete} />
    </Entrance>
  );
}

function DateField(props: {
  label: string;
  a11y: string;
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
  placeholder: string;
  wide?: boolean;
}) {
  return (
    <View style={[styles.field, props.wide && styles.fieldWide]}>
      <Text style={styles.fieldLabel}>{props.label}</Text>
      <TextInput
        value={props.value}
        onChangeText={(t) => props.onChange(t.replace(/\D/g, ''))}
        keyboardType="number-pad"
        maxLength={props.maxLength}
        placeholder={props.placeholder}
        placeholderTextColor={colors.textFaint}
        accessibilityLabel={props.a11y}
        style={styles.input}
      />
    </View>
  );
}

function AboutStep({ onNext }: { onNext: () => void }) {
  // The button unlocks once the whole explainer has been seen (UX spec 3.1).
  const t = useT();
  const [scrolledToEnd, setScrolledToEnd] = useState(false);
  // Layout and content size arrive in either order; keep both and compare.
  const [viewport, setViewport] = useState(0);
  const [content, setContent] = useState(0);
  const fits = viewport > 0 && content > 0 && content <= viewport + 8;
  const seenAll = scrolledToEnd || fits;

  return (
    <Entrance variant="fromRight" style={styles.step}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={styles.block}
        onLayout={(e) => setViewport(e.nativeEvent.layout.height)}
        onContentSizeChange={(_, h) => setContent(h)}
        onScroll={({ nativeEvent: { contentOffset, contentSize, layoutMeasurement } }) => {
          if (contentOffset.y + layoutMeasurement.height >= contentSize.height - 24) setScrolledToEnd(true);
        }}
        scrollEventThrottle={64}
      >
        <Text style={shared.title}>{t('about.title')}</Text>
        <WhatEmberIs />
      </ScrollView>
      <PrimaryButton label={t('onboarding.understand')} onPress={onNext} disabled={!seenAll} />
    </Entrance>
  );
}

function ChoicesStep() {
  const { service } = usePreferencesModule();
  const t = useT();
  const [analyticsConsent, setAnalytics] = useState(true);
  const [romance, setRomance] = useState(true);

  return (
    <Entrance variant="fromRight" style={styles.step}>
      <View style={styles.block}>
        <Text style={shared.title}>{t('onboarding.choicesTitle')}</Text>
        <Text style={shared.body}>{t('onboarding.choicesBody')}</Text>
        <View>
          <ToggleRow
            title={t('settings.analytics')}
            description={t('settings.analyticsBody')}
            value={analyticsConsent}
            onChange={setAnalytics}
          />
          <ToggleRow
            title={t('onboarding.allowRomance')}
            description={t('settings.romanceBody')}
            value={romance}
            onChange={setRomance}
          />
        </View>
      </View>
      <PrimaryButton
        label={t('onboarding.startChatting')}
        onPress={() => service.completeOnboarding({ analyticsConsent, romance })}
      />
    </Entrance>
  );
}

/** PRD FR-1.1: under-18 users can't chat. Shown for a day after an under-18 answer. */
export function MinorScreen() {
  const t = useT();
  return (
    <View style={styles.screen}>
      <SafeAreaView style={[styles.flex, styles.step]}>
        <View style={styles.center}>
          <Orb emoji="🌙" color="#5AB0FF" size={96} />
          <Text style={[shared.title, styles.centerText]}>{t('onboarding.minorTitle')}</Text>
          <Text style={[shared.body, styles.centerText]}>{t('onboarding.minorBody')}</Text>
          <Text style={[shared.body, styles.centerText]}>
            {t('onboarding.minorHelpBefore')}
            <Text style={shared.link} accessibilityRole="link" onPress={() => void Linking.openURL(HELPLINE_DIRECTORY)}>
              {t('onboarding.minorHelpLink')}
            </Text>
            {t('onboarding.minorHelpAfter')}
          </Text>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1 },
  progress: { flexDirection: 'row', justifyContent: 'center', gap: 6, paddingTop: spacing.md },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.border },
  dotActive: { width: 20, backgroundColor: colors.primary },
  step: { flex: 1, justifyContent: 'space-between', padding: spacing.xl, gap: spacing.lg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  centerText: { textAlign: 'center' },
  block: { gap: spacing.lg, paddingBottom: spacing.lg },
  dateRow: { flexDirection: 'row', gap: spacing.md },
  field: { flex: 1, gap: spacing.xs },
  fieldWide: { flex: 1.6 },
  fieldLabel: { ...font.caption, color: colors.textMuted },
  input: {
    ...font.heading,
    color: colors.text,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    textAlign: 'center',
  },
  error: { ...font.caption, color: colors.danger },
});
