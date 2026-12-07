import { isNumericString, isLocalDate, isLocalTimestamp } from '@agmp/calc-engine';
import { badRequest } from './errors.js';

/**
 * Small input checks for request bodies. Each returns the cleaned value
 * or throws a 400 error naming the field.
 */

export function text(body, field, { required = false } = {}) {
  const value = body?.[field];
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`"${field}" is required.`);
    return '';
  }
  if (typeof value !== 'string') throw badRequest(`"${field}" must be text.`);
  return value.trim();
}

export function lines(body, field) {
  const value = body?.[field];
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw badRequest(`"${field}" must be a list of text lines.`);
  }
  return value.map((v) => v.trim()).filter((v) => v !== '');
}

export function number(body, field, { required = false } = {}) {
  const value = body?.[field];
  if (value === undefined || value === null || value === '') {
    if (required) throw badRequest(`"${field}" is required.`);
    return null;
  }
  const textValue = String(value).trim();
  if (!isNumericString(textValue)) throw badRequest(`"${field}" must be a number, e.g. 105 or 2.5.`);
  return textValue.startsWith('+') ? textValue.slice(1) : textValue;
}

export function date(body, field, { required = false } = {}) {
  const value = text(body, field, { required });
  if (value === '') return null;
  if (!isLocalDate(value)) throw badRequest(`"${field}" must be a date YYYY-MM-DD.`);
  return value;
}

export function timestamp(body, field) {
  const value = text(body, field, { required: true });
  if (!isLocalTimestamp(value)) throw badRequest(`"${field}" must be a local time YYYY-MM-DDTHH:mm:ss.`);
  return value;
}

export function oneOf(body, field, allowed, { required = false } = {}) {
  const value = text(body, field, { required });
  if (value === '') return null;
  if (!allowed.includes(value)) throw badRequest(`"${field}" must be one of: ${allowed.join(', ')}.`);
  return value;
}
