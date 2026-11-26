import { Section, Text } from '@react-email/components';

import { getUnsuspensionEmailGuidance } from '@/lib/admin/unsuspensionEmailContent';

import EmailButton from './components/EmailButton';
import EmailHeading from './components/EmailHeading';
import EmailLayout from './components/EmailLayout';
import EmailText from './components/EmailText';
import {
  emailCalloutLabelStyle,
  emailCalloutStyle,
  emailCalloutTitleStyle,
  emailTextStyle,
} from './components/styles';

const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || '';

export const AdminUnsuspensionEmail = ({
  preview,
  fullName,
  recipientEmail,
  nickname,
  suspendedReason,
  deletionWasCanceled,
}: {
  preview?: boolean;
  fullName: string;
  recipientEmail?: string;
  nickname?: string | null;
  suspendedReason?: string | null;
  deletionWasCanceled?: boolean;
}) => {
  if (preview) {
    fullName = 'John Doe';
    recipientEmail = 'john.doe@example.com';
    nickname = 'johndoe';
    suspendedReason = 'Unverified website';
    deletionWasCanceled = true;
  }

  const { reasonLabel, guidanceLines } = getUnsuspensionEmailGuidance(suspendedReason);
  const profileHref = nickname?.trim()
    ? `${baseUrl}/@${nickname.trim()}`
    : `${baseUrl}/auth/login`;
  const profileCta = nickname?.trim() ? 'View your profile' : 'Sign in';

  const previewText = 'Your account suspension has been lifted';

  return (
    <EmailLayout
      previewText={previewText}
      fullName={fullName}
      recipientEmail={recipientEmail}
    >
      <EmailHeading>
        Your account has been restored
      </EmailHeading>

      <EmailText>
        Hi
        {' '}
        {fullName}
        ,
      </EmailText>
      <br />

      <EmailText>
        An administrator has lifted the suspension on your Creative Photography Group account. You can
        sign in again and participate as usual
        {deletionWasCanceled ? (
          <>
            , and the scheduled account deletion tied to this suspension has been canceled
          </>
        ) : (
          ''
        )}
        .
      </EmailText>

      {reasonLabel && (
        <Section
          style={{ ...emailCalloutStyle, marginTop: '16px', marginBottom: '16px' }}
        >
          <Text
            style={emailCalloutLabelStyle}
          >
            Reason for the earlier suspension
          </Text>
          <Text
            style={emailCalloutTitleStyle}
          >
            {reasonLabel}
          </Text>
        </Section>
      )}

      <EmailText
        style={{ marginBottom: '8px' }}
      >
        To stay in good standing:
      </EmailText>

      {guidanceLines.map((line) => (
        <Text
          key={line}
          style={{ ...emailTextStyle, margin: '0 0 8px 16px', lineHeight: '22px' }}
        >
          •
          {' '}
          {line}
        </Text>
      ))}

      <EmailText>
        If anything on your profile was removed while your account was restricted, you can update it
        from your account settings — but please keep the guidance above in mind.
      </EmailText>

      <EmailText>
        Questions?
        {' '}
        <a
          href={`${baseUrl}/contact`}
          style={{ color: 'inherit', textDecoration: 'underline' }}
        >
          Contact us
        </a>
        {' '}
        and refer to this message.
      </EmailText>

      <EmailButton
        href={profileHref}
        style={{ marginTop: '12px' }}
      >
        {profileCta}
      </EmailButton>
    </EmailLayout>
  );
};

export default AdminUnsuspensionEmail;
