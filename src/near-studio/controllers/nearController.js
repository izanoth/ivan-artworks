'use client';

import { useEffect, useRef } from "react";

import { 
    call as nearCall, 
    yoctoToNear as _yoctoToNear,
    nearToYocto as _nearToYocto,
} from "../services/near";
import {
    openSession as svcOpenSession,
    closeSession as svcCloseSession,
    getSessionInfo as svcGetSessionInfo,
    getSupportedNetworks as svcGetSupportedNetworks,
} from "../services/session";


export async function openSession(params) {
    return await svcOpenSession(params);
}

export function closeSession() {
    return svcCloseSession();
}

export function getSessionInfo() {
    return svcGetSessionInfo();
}

export function getSupportedNetworks() {
    return svcGetSupportedNetworks();
}

export function yoctoToNear(yocto) {
    return _yoctoToNear(yocto);
}

export function nearToYocto(near) {
    return _nearToYocto(near);
}

export async function purchase({ contractId, tokenId, marketplaceId, depositNear, gas, accountId }) {
    const result = await nearCall(
        "nft_buy",
        {
            token_id: tokenId,
            memo: `zanoth-artworks:${marketplaceId}`,
        },
        depositNear,
        gas,
    );

    const txHash = result.transactionHash || result.log?.transactionHash || (result.result && (result.result.transaction?.hash || result.result.transaction_outcome?.id)) || null;

    return { result, transactionHash: txHash };
}


export const getMediaUrl = (metadataJson) => {
  try {
    return JSON.parse(metadataJson)?.media || "";
  } catch {
    return "";
  }
};

export const copyToClipboard = (text) => {
  if (!text) return;
  navigator.clipboard?.writeText(text);
};

/**
 * Converte um buffer de bytes em string Base64.
 * Compatível com navegadores e ambientes JavaScript/Node.
 */
function bufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  if (typeof btoa === "function") {
    let binary = "";
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  return "";
}

export function useAutoSha256Hash({ recordId, sourceValue, onHashChange }) {
  const lastIdRef = useRef(recordId);
  const lastSourceRef = useRef(sourceValue);

  useEffect(() => {
    // Sincroniza referências sem sobrescrever o hash quando o registro muda (Editar/Limpar)
    if (lastIdRef.current !== recordId) {
      lastIdRef.current = recordId;
      lastSourceRef.current = sourceValue;
      return;
    }

    if (sourceValue === lastSourceRef.current) return;
    lastSourceRef.current = sourceValue;

    const trimmed = (sourceValue || "").trim();
    if (!trimmed) {
      onHashChange("");
      return;
    }

    let active = true;
    sha256Base64(trimmed).then((hash) => {
      if (active && hash) onHashChange(hash);
    });

    return () => {
      active = false;
    };
  }, [recordId, sourceValue, onHashChange]);
}


/**
 * Gera hash SHA-256 em Base64 a partir de uma string.
 * Função pura e assíncrona com fallback universal.
 *
 * @param {string} input - String de entrada (ex: URL de mídia ou referência)
 * @returns {Promise<string>} Hash Base64 gerado
 */
export async function sha256Base64(input) {
  if (typeof input !== "string" || !input.trim()) {
    return "";
  }

  const trimmed = input.trim();

  // Web Crypto API (padrão em navegadores e Node 18+)
  if (typeof globalThis !== "undefined" && globalThis.crypto?.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(trimmed);
    const hashBuffer = await globalThis.crypto.subtle.digest("SHA-256", data);
    return bufferToBase64(hashBuffer);
  }

  // Fallback para Node.js puro sem subtle
  if (typeof Buffer !== "undefined") {
    try {
      const crypto = await import("crypto");
      return crypto.createHash("sha256").update(trimmed).digest("base64");
    } catch {
      // noop
    }
  }

  return "";
}

/**
 * Valida se uma string é uma codificação Base64 válida.
 * Função pura e síncrona.
 *
 * @param {string} str - String a ser testada
 * @returns {boolean}
 */
export function isValidBase64(str) {
  if (typeof str !== "string") return false;
  const trimmed = str.trim();
  if (!trimmed) return false;

  // Comprimento em Base64 deve ser múltiplo de 4
  if (trimmed.length % 4 !== 0) return false;

  // Regex para caracteres permitidos em Base64 e padding correto
  const base64Regex = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
  if (!base64Regex.test(trimmed)) return false;

  try {
    if (typeof atob === "function") {
      return btoa(atob(trimmed)) === trimmed;
    }
    if (typeof Buffer !== "undefined") {
      return Buffer.from(trimmed, "base64").toString("base64") === trimmed;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Validador unificado de campo de hash Base64 (media_hash e reference_hash).
 * Reutiliza a mesma lógica sem duplicação de código.
 *
 * @param {string|null|undefined} hash - Valor do hash
 * @param {string} [fieldName="Hash"] - Nome do campo para exibição no erro
 * @returns {{ isValid: boolean, error?: string }}
 */
export function validateBase64Hash(hash, fieldName = "Hash") {
  if (!hash || typeof hash !== "string" || !hash.trim()) {
    return { isValid: true };
  }
  const trimmed = hash.trim();
  if (!isValidBase64(trimmed)) {
    return {
      isValid: false,
      error: `O campo ${fieldName} não é um hash Base64 válido. Deve ser uma string Base64 válida (ex: SHA-256 com 44 caracteres).`,
    };
  }
  return { isValid: true };
}

/**
 * Valida uma lista de campos de hash reutilizando a mesma lógica.
 *
 * @param {Array<{ value: string, name: string }>} fields
 * @returns {{ isValid: boolean, errors: string[] }}
 */
export function validateHashes(fields = []) {
  const errors = [];
  for (const { value, name } of fields) {
    const result = validateBase64Hash(value, name);
    if (!result.isValid && result.error) {
      errors.push(result.error);
    }
  }
  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Parse, sanitização e validação de JSON no frontend.
 * - Remove chaves vazias ou apenas espaços.
 * - Previne e acusa chaves duplicadas.
 * - Valida se a estrutura é um objeto serializável.
 *
 * @param {string|object} rawInput
 * @returns {{ isValid: boolean, error: string|null, sanitizedJson: string|null, parsed: any }}
 */
export function sanitizeAndValidateJson(rawInput) {
  if (rawInput === null || rawInput === undefined) {
    return { isValid: true, error: null, sanitizedJson: null, parsed: null };
  }

  let text = typeof rawInput === "string" ? rawInput.trim() : "";
  if (typeof rawInput !== "string") {
    try {
      text = JSON.stringify(rawInput);
    } catch {
      return { isValid: false, error: "Estrutura JSON não serializável.", sanitizedJson: null, parsed: null };
    }
  }

  if (!text) {
    return { isValid: true, error: null, sanitizedJson: null, parsed: null };
  }

  // Detecção de chaves duplicadas no texto bruto JSON
  const keyMatches = [];
  const keyRegex = /"([^"\\]*(?:\\.[^"\\]*)*)"\s*:/g;
  let match;
  while ((match = keyRegex.exec(text)) !== null) {
    keyMatches.push(match[1]);
  }

  const seenKeys = new Set();
  const duplicateKeys = new Set();
  for (const k of keyMatches) {
    if (seenKeys.has(k)) {
      duplicateKeys.add(k);
    } else {
      seenKeys.add(k);
    }
  }

  if (duplicateKeys.size > 0) {
    return {
      isValid: false,
      error: `Chave(s) duplicada(s) detectada(s): ${Array.from(duplicateKeys).map((k) => `"${k}"`).join(", ")}. As chaves no JSON devem ser únicas.`,
      sanitizedJson: null,
      parsed: null,
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return {
      isValid: false,
      error: `JSON inválido: ${err.message}`,
      sanitizedJson: null,
      parsed: null,
    };
  }

  if (typeof parsed !== "object" || parsed === null) {
    return {
      isValid: false,
      error: "O campo extra deve conter um objeto ou array JSON válido.",
      sanitizedJson: null,
      parsed: null,
    };
  }

  // Sanitização: remove recursivamente chaves vazias ou com apenas espaços em branco
  const sanitize = (val) => {
    if (Array.isArray(val)) {
      return val.map(sanitize);
    }
    if (val !== null && typeof val === "object") {
      const cleanObj = {};
      for (const [k, v] of Object.entries(val)) {
        const trimmedKey = k.trim();
        if (trimmedKey) {
          cleanObj[trimmedKey] = sanitize(v);
        }
      }
      return cleanObj;
    }
    return val;
  };

  const sanitized = sanitize(parsed);
  const keysCount = Object.keys(sanitized).length;

  return {
    isValid: true,
    error: null,
    sanitizedJson: keysCount > 0 ? JSON.stringify(sanitized) : null,
    parsed: sanitized,
  };
}

export default { 
    yoctoToNear,
    nearToYocto,
    purchase,
    openSession, 
    closeSession, 
    getSessionInfo, 
    getSupportedNetworks,
    sha256Base64,
    isValidBase64,
    validateBase64Hash,
    validateHashes,
    sanitizeAndValidateJson,
 };
