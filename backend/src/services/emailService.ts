import nodemailer, { Transporter } from 'nodemailer';
import { env } from '../config/env';
import { logger } from '../utils/logger';

export interface TransactionalEmailInput {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

export interface EmailDispatchResult {
  sent: boolean;
  configured: boolean;
  skippedReason?: string;
  error?: string;
}

const PLACEHOLDER_TOKENS = ['your-resend-api-key', 'replace-with', 'example.com'];

let cachedTransporter: Transporter | null = null;

export const isTransactionalSmtpConfigured = (): boolean => {
  const { host, user, pass, from } = env.smtp;
  if (!host.trim() || !user.trim() || !pass.trim() || !from.trim()) {
    return false;
  }

  const combined = `${host} ${user} ${pass}`.toLowerCase();
  if (PLACEHOLDER_TOKENS.some((token) => combined.includes(token))) {
    return false;
  }

  // Reject unverified Resend testing sender for arbitrary multi-user production dispatch
  if (from.trim().toLowerCase() === 'onboarding@resend.dev' && env.nodeEnv === 'production') {
    return false;
  }

  return true;
};

export const getSmtpStatusSummary = (): {
  transactionalSmtpConfigured: boolean;
  host: string | null;
  port: number;
  senderAddress: string | null;
  sandboxSenderWarning: boolean;
} => {
  const from = env.smtp.from.trim() || null;
  return {
    transactionalSmtpConfigured: isTransactionalSmtpConfigured(),
    host: env.smtp.host.trim() || null,
    port: env.smtp.port,
    senderAddress: from,
    sandboxSenderWarning: Boolean(from && from.toLowerCase() === 'onboarding@resend.dev'),
  };
};

const getTransporter = (): Transporter | null => {
  if (!isTransactionalSmtpConfigured()) {
    return null;
  }

  if (cachedTransporter) {
    return cachedTransporter;
  }

  cachedTransporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: {
      user: env.smtp.user,
      pass: env.smtp.pass,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  return cachedTransporter;
};

export const sendTransactionalEmail = async (
  input: TransactionalEmailInput,
): Promise<EmailDispatchResult> => {
  if (!input.to || !input.to.includes('@')) {
    return {
      sent: false,
      configured: isTransactionalSmtpConfigured(),
      skippedReason: 'Invalid recipient email.',
    };
  }

  const transporter = getTransporter();
  if (!transporter) {
    return {
      sent: false,
      configured: false,
      skippedReason: 'Transactional SMTP is not configured in backend environment.',
    };
  }

  try {
    await transporter.sendMail({
      from: env.smtp.from,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    return { sent: true, configured: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    logger.warn(`Transactional email dispatch failed cleanly: ${msg}`);
    return {
      sent: false,
      configured: true,
      error: msg,
    };
  }
};
