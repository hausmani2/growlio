import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, Spin, Typography, message } from 'antd';
import { useNavigate, useParams } from 'react-router-dom';
import { apiGet, apiPost } from '../../utils/axiosInterceptors';
import useStore from '../../store/store';
import {
  clearFranchiseInviteReturn,
  setFranchiseInviteReturn,
} from '../../utils/franchiseContext';

const { Title, Paragraph, Text } = Typography;

const FranchiseInviteAccept = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const isAuthenticated = useStore((s) => s.isAuthenticated);
  const user = useStore((s) => s.user);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [startingSetup, setStartingSetup] = useState(false);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [joined, setJoined] = useState(false);
  const [joinError, setJoinError] = useState(null);
  const autoJoinAttempted = useRef(false);

  const loadPreview = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const response = await apiGet(`/restaurant_v2/franchise/invite/${token}/`);
      setPreview(response?.data);
    } catch (err) {
      setError(
        err?.response?.data?.detail ||
          err?.response?.data?.error ||
          'This invitation link is invalid or expired.'
      );
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadPreview();
  }, [loadPreview]);

  const handleJoin = useCallback(async () => {
    if (!token || joining || joined || joinError) return;
    setJoining(true);
    setJoinError(null);
    try {
      await apiPost(`/restaurant_v2/franchise/invite/${token}/accept/`, {});
      setJoined(true);
      message.success('You joined the location network.');
      clearFranchiseInviteReturn();
      // Refresh preview so status shows joined if they stay on the page
      try {
        const response = await apiGet(`/restaurant_v2/franchise/invite/${token}/`);
        setPreview(response?.data);
      } catch (_) {
        /* ignore */
      }
    } catch (err) {
      const data = err?.response?.data;
      const msg =
        (typeof data === 'string' && data) ||
        data?.detail ||
        data?.error ||
        (Array.isArray(data?.non_field_errors) && data.non_field_errors[0]) ||
        (typeof data === 'object' &&
          data &&
          Object.values(data).flat?.()?.[0]) ||
        err?.message ||
        'Could not accept invitation.';
      const text = typeof msg === 'string' ? msg : 'Could not accept invitation.';
      // Keep autoJoinAttempted=true so we never infinite-retry accept.
      setJoinError(text);
      message.error(text);
    } finally {
      setJoining(false);
    }
  }, [token, joining, joined, joinError]);

  const goAuth = useCallback(
    (path) => {
      const returnTo = `/franchise/invite/${token}`;
      setFranchiseInviteReturn(returnTo);
      navigate(`${path}?next=${encodeURIComponent(returnTo)}`);
    },
    [token, navigate]
  );

  const handleSetupAccount = useCallback(async () => {
    if (!token || startingSetup) return;
    setStartingSetup(true);
    setFranchiseInviteReturn(`/franchise/invite/${token}`);
    try {
      const response = await apiPost(`/restaurant_v2/franchise/invite/${token}/setup/`, {});
      const setupUrl = response?.data?.setup_url;
      if (!setupUrl) {
        throw new Error('Setup link was not returned.');
      }
      // Prefer relative navigation when the URL is on this origin.
      try {
        const parsed = new URL(setupUrl, window.location.origin);
        if (parsed.origin === window.location.origin) {
          navigate(`${parsed.pathname}${parsed.search}`, { replace: true });
          return;
        }
      } catch (_) {
        /* fall through */
      }
      window.location.assign(setupUrl);
    } catch (err) {
      const data = err?.response?.data;
      const actionKind = data?.action_kind;
      const msg =
        data?.error ||
        data?.detail ||
        err?.message ||
        'Could not start account setup.';
      if (actionKind === 'login') {
        message.info(msg);
        goAuth('/login');
        return;
      }
      message.error(typeof msg === 'string' ? msg : 'Could not start account setup.');
    } finally {
      setStartingSetup(false);
    }
  }, [token, startingSetup, navigate, goAuth]);

  // Creating an account alone does not join — accept must be called.
  // When the invitee returns authenticated, join automatically (once).
  useEffect(() => {
    if (
      loading ||
      error ||
      joinError ||
      !preview?.can_accept ||
      !isAuthenticated ||
      joined ||
      joining ||
      autoJoinAttempted.current
    ) {
      return;
    }
    if (
      user?.email &&
      preview.email &&
      user.email.toLowerCase() !== String(preview.email).toLowerCase()
    ) {
      return;
    }
    autoJoinAttempted.current = true;
    handleJoin();
  }, [
    loading,
    error,
    joinError,
    preview,
    isAuthenticated,
    user?.email,
    joined,
    joining,
    handleJoin,
  ]);

  if (loading || (isAuthenticated && preview?.can_accept && !joined && joining)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FFFBF6]">
        <div className="text-center">
          <Spin size="large" />
          {joining && (
            <p className="mt-4 text-gray-600">Joining the location network…</p>
          )}
        </div>
      </div>
    );
  }

  const needsSetup =
    preview?.needs_password_setup || preview?.action_kind === 'set_password';

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#FFFBF6] px-4 py-10">
      <Card className="w-full max-w-lg shadow-md border-0">
        <Title level={3} className="!text-orange-600 !mb-2">
          Location network invitation
        </Title>
        {error && <Alert type="error" showIcon message={error} className="mb-4" />}
        {!error && preview && (
          <>
            <Paragraph className="text-gray-700">
              <Text strong>{preview.franchisor_name || 'A franchisor'}</Text> invited{' '}
              <Text strong>{preview.contact_name}</Text> to join as{' '}
              <Text strong>{preview.location_name}</Text>.
            </Paragraph>
            <Paragraph type="secondary" className="!mb-4">
              Invitation email: {preview.email}
            </Paragraph>
            {joined || preview.status === 'joined' ? (
              <Alert
                type="success"
                showIcon
                message="You're linked. Continue to your dashboard to finish setup."
                className="mb-4"
              />
            ) : joinError ? (
              <div className="space-y-3">
                <Alert type="error" showIcon message={joinError} className="mb-0" />
                <Button type="primary" className="bg-orange-500" onClick={() => navigate('/')}>
                  Go to dashboard
                </Button>
              </div>
            ) : !preview.can_accept ? (
              <Alert
                type="info"
                showIcon
                message={`This invitation is ${preview.status || 'unavailable'}.`}
                className="mb-4"
              />
            ) : !isAuthenticated ? (
              needsSetup ? (
                <div className="space-y-3">
                  <Alert
                    type="info"
                    showIcon
                    message="You don't have a Growlio password yet. Set up your account to join this network."
                  />
                  <Button
                    type="primary"
                    className="bg-orange-500"
                    loading={startingSetup}
                    onClick={handleSetupAccount}
                  >
                    Set up your account
                  </Button>
                  <Button onClick={() => goAuth('/login')}>Already set a password? Log in</Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <Alert
                    type="info"
                    showIcon
                    message="You already have a Growlio account. Log in with this email to join."
                  />
                  <Button type="primary" className="bg-orange-500" onClick={() => goAuth('/login')}>
                    Log in to join
                  </Button>
                </div>
              )
            ) : (
              <div className="space-y-3">
                {user?.email &&
                  preview.email &&
                  user.email.toLowerCase() !== preview.email.toLowerCase() && (
                    <Alert
                      type="warning"
                      showIcon
                      message={`You're signed in as ${user.email}. Accept with ${preview.email}.`}
                    />
                  )}
                <Button
                  type="primary"
                  className="bg-orange-500"
                  loading={joining}
                  onClick={handleJoin}
                >
                  Join network
                </Button>
              </div>
            )}
            {(joined || preview.status === 'joined') && (
              <Button
                type="primary"
                className="bg-orange-500 mt-4"
                onClick={() => navigate('/dashboard')}
              >
                Go to dashboard
              </Button>
            )}
          </>
        )}
      </Card>
    </div>
  );
};

export default FranchiseInviteAccept;
