import {
    sha256Base64,
    isValidBase64,
    validateHashes,
    sanitizeAndValidateJson,
    useAutoSha256Hash,
} from "@near/controllers/nearController";
import React, { useEffect, useRef, useState, useCallback } from "react";
import { getContractId, getNetwork } from "@/near-studio/services/near";

function Card({ title, children, style }) {
    return (
        <section className="card" style={style}>
            <h1 style={{ fontSize: "22px", fontWeight: "500", paddingBottom: "20px" }}>{title}</h1>
            {children}
        </section>
    );
}

/**
 * Converte uma string JSON em uma lista de entradas estruturadas para o construtor.
 */
function parseJsonToEntries(jsonStr) {
    if (!jsonStr || typeof jsonStr !== "string" || !jsonStr.trim()) {
        return [];
    }
    try {
        const parsed = JSON.parse(jsonStr);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
            return [];
        }

        return Object.entries(parsed).map(([key, val], idx) => {
            const id = `entry_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 7)}`;
            if (Array.isArray(val)) {
                return {
                    id,
                    key,
                    type: "array",
                    value: val.map((item) => (typeof item === "object" ? JSON.stringify(item) : String(item ?? ""))),
                };
            }
            if (typeof val === "number") {
                return {
                    id,
                    key,
                    type: "number",
                    value: val,
                };
            }
            return {
                id,
                key,
                type: "string",
                value: typeof val === "object" ? JSON.stringify(val) : String(val ?? ""),
            };
        });
    } catch {
        return [];
    }
}

/**
 * Serializa uma lista de entradas para um objeto sanitizado.
 * Remove chaves vazias e trata tipos (string, number, array).
 */
function serializeEntries(entries) {
    const result = {};
    const duplicateKeys = new Set();
    const seenKeys = new Set();

    for (const entry of entries) {
        const trimmedKey = (entry.key || "").trim();
        if (!trimmedKey) continue;

        if (seenKeys.has(trimmedKey)) {
            duplicateKeys.add(trimmedKey);
        } else {
            seenKeys.add(trimmedKey);
        }

        if (entry.type === "number") {
            result[trimmedKey] = entry.value === "" ? 0 : Number(entry.value);
        } else if (entry.type === "array") {
            const arr = Array.isArray(entry.value) ? entry.value : [];
            result[trimmedKey] = arr
                .map((item) => (typeof item === "string" ? item.trim() : item))
                .filter((item) => item !== "");
        } else {
            result[trimmedKey] = typeof entry.value === "string" ? entry.value.trim() : String(entry.value ?? "");
        }
    }

    const hasEntries = Object.keys(result).length > 0;
    return {
        obj: result,
        jsonString: hasEntries ? JSON.stringify(result) : "",
        duplicateKeys: Array.from(duplicateKeys),
    };
}

function ExtraJsonBuilder({
    value = "",
    onChange,
    disabled = false,
}) {
    const [mode, setMode] = useState("visual"); // "visual" | "raw"
    const [entries, setEntries] = useState(() => parseJsonToEntries(value));
    const [rawText, setRawText] = useState(value || "");
    const [localError, setLocalError] = useState(null);

    // Armazena a última string JSON gerada internamente para não causar loops ao sincronizar
    const lastEmittedValueRef = useRef(value);

    // Sincroniza se a prop "value" mudar externamente (ex: carregar coleção ou resetar form)
    useEffect(() => {
        if (value !== lastEmittedValueRef.current) {
            lastEmittedValueRef.current = value;
            setRawText(value || "");
            const newEntries = parseJsonToEntries(value);
            setEntries(newEntries);
            setLocalError(null);
        }
    }, [value]);

    // Emite alterações geradas no modo visual
    const emitEntriesChange = useCallback(
        (newEntries) => {
            setEntries(newEntries);
            const { jsonString, duplicateKeys } = serializeEntries(newEntries);

            if (duplicateKeys.length > 0) {
                setLocalError(`Aviso: Chave duplicada detectada: "${duplicateKeys[0]}". As chaves devem ser únicas.`);
            } else {
                setLocalError(null);
            }

            lastEmittedValueRef.current = jsonString;
            setRawText(jsonString ? JSON.stringify(JSON.parse(jsonString), null, 2) : "");
            onChange?.(jsonString);
        },
        [onChange]
    );

    // Adiciona nova linha key: value
    const handleAddEntry = () => {
        const newEntry = {
            id: `entry_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            key: "",
            type: "string",
            value: "",
        };
        emitEntriesChange([...entries, newEntry]);
    };

    // Remove linha existente
    const handleRemoveEntry = (id) => {
        const next = entries.filter((e) => e.id !== id);
        emitEntriesChange(next);
    };

    // Atualiza campo (key, type, value)
    const handleUpdateEntry = (id, field, val) => {
        const next = entries.map((entry) => {
            if (entry.id !== id) return entry;

            if (field === "type") {
                let defaultValue = "";
                if (val === "number") defaultValue = 0;
                if (val === "array") defaultValue = [""];
                return { ...entry, type: val, value: defaultValue };
            }

            return { ...entry, [field]: val };
        });
        emitEntriesChange(next);
    };

    // Gerenciamento de itens do tipo array
    const handleAddArrayItem = (entryId) => {
        const next = entries.map((entry) => {
            if (entry.id !== entryId) return entry;
            const currentList = Array.isArray(entry.value) ? entry.value : [];
            return { ...entry, value: [...currentList, ""] };
        });
        emitEntriesChange(next);
    };

    const handleUpdateArrayItem = (entryId, itemIndex, itemVal) => {
        const next = entries.map((entry) => {
            if (entry.id !== entryId) return entry;
            const currentList = Array.isArray(entry.value) ? [...entry.value] : [];
            currentList[itemIndex] = itemVal;
            return { ...entry, value: currentList };
        });
        emitEntriesChange(next);
    };

    const handleRemoveArrayItem = (entryId, itemIndex) => {
        const next = entries.map((entry) => {
            if (entry.id !== entryId) return entry;
            const currentList = Array.isArray(entry.value) ? [...entry.value] : [];
            currentList.splice(itemIndex, 1);
            return { ...entry, value: currentList };
        });
        emitEntriesChange(next);
    };

    // Tratamento no modo JSON Direto (Raw)
    const handleRawTextChange = (e) => {
        const text = e.target.value;
        setRawText(text);

        if (!text.trim()) {
            setLocalError(null);
            lastEmittedValueRef.current = "";
            onChange?.("");
            setEntries([]);
            return;
        }

        const validation = sanitizeAndValidateJson(text);
        if (!validation.isValid) {
            setLocalError(validation.error);
            lastEmittedValueRef.current = text;
            onChange?.(text); // Mantém o texto que o usuário está digitando
        } else {
            setLocalError(null);
            lastEmittedValueRef.current = validation.sanitizedJson || "";
            onChange?.(validation.sanitizedJson || "");
        }
    };

    // Alterna entre modo visual e JSON bruto
    const handleToggleMode = (newMode) => {
        if (newMode === mode) return;

        if (newMode === "raw") {
            const { obj } = serializeEntries(entries);
            setRawText(Object.keys(obj).length > 0 ? JSON.stringify(obj, null, 2) : "");
            setMode("raw");
        } else {
            // Alternando para visual: parseia o texto bruto
            if (!rawText.trim()) {
                setEntries([]);
                setLocalError(null);
                setMode("visual");
                return;
            }

            const validation = sanitizeAndValidateJson(rawText);
            if (!validation.isValid) {
                setLocalError(`Não foi possível alternar para o modo visual: ${validation.error}`);
                return;
            }

            setLocalError(null);
            setEntries(parseJsonToEntries(validation.sanitizedJson || ""));
            setMode("visual");
        }
    };

    return (
        <div
            style={{
                display: "flex",
                flexDirection: "column",
                gap: "10px",
                width: "100%",
                background: "rgba(15, 23, 42, 0.65)",
                border: "1px solid rgba(125, 211, 252, 0.25)",
                borderRadius: "10px",
                padding: "14px",
                boxSizing: "border-box",
            }}
        >
            {/* Cabeçalho do Construtor */}
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: "8px",
                }}
            >
                <div>
                    <span style={{ fontSize: "0.88rem", fontWeight: 700, color: "#e2e8f0" }}>
                        Metadados Extras (extra JSON NEP-177)
                    </span>
                    <span style={{ display: "block", fontSize: "0.78rem", color: "#94a3b8" }}>
                        Pares chave-valor opcionais para atributos, raridade ou metadados estendidos.
                    </span>
                </div>

                {/* Alternador de Modo */}
                <div style={{ display: "flex", gap: "4px", background: "rgba(2, 6, 23, 0.7)", padding: "3px", borderRadius: "6px" }}>
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleToggleMode("visual")}
                        style={{
                            padding: "4px 10px",
                            fontSize: "0.78rem",
                            fontWeight: mode === "visual" ? 700 : 500,
                            color: mode === "visual" ? "#38bdf8" : "#94a3b8",
                            background: mode === "visual" ? "rgba(14, 165, 233, 0.18)" : "transparent",
                            border: mode === "visual" ? "1px solid rgba(56, 189, 248, 0.4)" : "1px solid transparent",
                            borderRadius: "4px",
                            cursor: disabled ? "not-allowed" : "pointer",
                        }}
                    >
                        Construtor Visual
                    </button>
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={() => handleToggleMode("raw")}
                        style={{
                            padding: "4px 10px",
                            fontSize: "0.78rem",
                            fontWeight: mode === "raw" ? 700 : 500,
                            color: mode === "raw" ? "#38bdf8" : "#94a3b8",
                            background: mode === "raw" ? "rgba(14, 165, 233, 0.18)" : "transparent",
                            border: mode === "raw" ? "1px solid rgba(56, 189, 248, 0.4)" : "1px solid transparent",
                            borderRadius: "4px",
                            cursor: disabled ? "not-allowed" : "pointer",
                        }}
                    >
                        JSON Bruto
                    </button>
                </div>
            </div>

            {/* Alerta de Erro ou Validação */}
            {localError && (
                <div
                    role="alert"
                    style={{
                        fontSize: "0.78rem",
                        color: "#fca5a5",
                        background: "rgba(239, 68, 68, 0.12)",
                        border: "1px solid rgba(239, 68, 68, 0.35)",
                        borderRadius: "6px",
                        padding: "8px 12px",
                    }}
                >
                    {localError}
                </div>
            )}

            {/* Modo Visual */}
            {mode === "visual" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                    {entries.length === 0 ? (
                        <div
                            style={{
                                padding: "16px",
                                textAlign: "center",
                                background: "rgba(2, 6, 23, 0.4)",
                                border: "1px dashed rgba(148, 163, 184, 0.25)",
                                borderRadius: "8px",
                                color: "#94a3b8",
                                fontSize: "0.82rem",
                            }}
                        >
                            Nenhum metadado extra configurado. Clique abaixo para adicionar propriedades estruturadas.
                        </div>
                    ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                            {entries.map((entry) => (
                                <div
                                    key={entry.id}
                                    style={{
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: "8px",
                                        background: "rgba(2, 6, 23, 0.75)",
                                        border: "1px solid rgba(148, 163, 184, 0.25)",
                                        borderRadius: "8px",
                                        padding: "10px 12px",
                                    }}
                                >
                                    <div
                                        style={{
                                            display: "flex",
                                            gap: "8px",
                                            alignItems: "center",
                                            flexWrap: "wrap",
                                        }}
                                    >
                                        {/* Chave (Key) */}
                                        <input
                                            placeholder="Chave (ex: attributes)"
                                            value={entry.key}
                                            disabled={disabled}
                                            onChange={(e) => handleUpdateEntry(entry.id, "key", e.target.value)}
                                            style={{
                                                flex: "1 1 140px",
                                                minWidth: 0,
                                                padding: "8px 10px",
                                                fontSize: "0.85rem",
                                                fontFamily: "monospace",
                                                backgroundColor: "rgba(15, 23, 42, 0.9)",
                                                border: "1px solid rgba(148, 163, 184, 0.3)",
                                                borderRadius: "6px",
                                                color: "#f1f5f9",
                                                outline: "none",
                                            }}
                                        />

                                        {/* Seletor de Tipo */}
                                        <select
                                            value={entry.type}
                                            disabled={disabled}
                                            onChange={(e) => handleUpdateEntry(entry.id, "type", e.target.value)}
                                            style={{
                                                flex: "0 0 130px",
                                                padding: "8px 10px",
                                                fontSize: "0.82rem",
                                                backgroundColor: "rgba(15, 23, 42, 0.9)",
                                                border: "1px solid rgba(148, 163, 184, 0.3)",
                                                borderRadius: "6px",
                                                color: "#38bdf8",
                                                fontWeight: 600,
                                                outline: "none",
                                            }}
                                        >
                                            <option value="string">Texto (String)</option>
                                            <option value="number">Número</option>
                                            <option value="array">Lista (Array)</option>
                                        </select>

                                        {/* Valor Simples (se não for array) */}
                                        {entry.type === "string" && (
                                            <input
                                                placeholder="Valor (string)"
                                                value={entry.value}
                                                disabled={disabled}
                                                onChange={(e) => handleUpdateEntry(entry.id, "value", e.target.value)}
                                                style={{
                                                    flex: "2 1 180px",
                                                    minWidth: 0,
                                                    padding: "8px 10px",
                                                    fontSize: "0.85rem",
                                                    backgroundColor: "rgba(15, 23, 42, 0.9)",
                                                    border: "1px solid rgba(148, 163, 184, 0.3)",
                                                    borderRadius: "6px",
                                                    color: "#f1f5f9",
                                                    outline: "none",
                                                }}
                                            />
                                        )}

                                        {entry.type === "number" && (
                                            <input
                                                type="number"
                                                placeholder="0"
                                                value={entry.value}
                                                disabled={disabled}
                                                onChange={(e) => handleUpdateEntry(entry.id, "value", e.target.value)}
                                                style={{
                                                    flex: "2 1 180px",
                                                    minWidth: 0,
                                                    padding: "8px 10px",
                                                    fontSize: "0.85rem",
                                                    backgroundColor: "rgba(15, 23, 42, 0.9)",
                                                    border: "1px solid rgba(148, 163, 184, 0.3)",
                                                    borderRadius: "6px",
                                                    color: "#f1f5f9",
                                                    outline: "none",
                                                }}
                                            />
                                        )}

                                        {/* Botão Remover Campo */}
                                        <button
                                            type="button"
                                            disabled={disabled}
                                            onClick={() => handleRemoveEntry(entry.id)}
                                            title="Remover campo"
                                            style={{
                                                flex: "0 0 auto",
                                                padding: "8px 12px",
                                                fontSize: "0.82rem",
                                                color: "#fca5a5",
                                                background: "rgba(239, 68, 68, 0.15)",
                                                border: "1px solid rgba(239, 68, 68, 0.3)",
                                                borderRadius: "6px",
                                                cursor: disabled ? "not-allowed" : "pointer",
                                            }}
                                        >
                                            ✕
                                        </button>
                                    </div>

                                    {/* Construtor de Itens para tipo Array */}
                                    {entry.type === "array" && (
                                        <div
                                            style={{
                                                padding: "10px",
                                                marginTop: "4px",
                                                background: "rgba(15, 23, 42, 0.8)",
                                                border: "1px solid rgba(56, 189, 248, 0.2)",
                                                borderRadius: "6px",
                                                display: "flex",
                                                flexDirection: "column",
                                                gap: "6px",
                                            }}
                                        >
                                            <span style={{ fontSize: "0.75rem", fontWeight: 600, color: "#7dd3fc" }}>
                                                Itens da Lista (Array):
                                            </span>

                                            {Array.isArray(entry.value) && entry.value.length === 0 ? (
                                                <span style={{ fontSize: "0.76rem", color: "#64748b" }}>Lista vazia.</span>
                                            ) : (
                                                Array.isArray(entry.value) &&
                                                entry.value.map((item, itemIdx) => (
                                                    <div
                                                        key={`item_${entry.id}_${itemIdx}`}
                                                        style={{ display: "flex", gap: "6px", alignItems: "center" }}
                                                    >
                                                        <span style={{ fontSize: "0.75rem", color: "#94a3b8", width: "24px" }}>
                                                            #{itemIdx + 1}
                                                        </span>
                                                        <input
                                                            placeholder={`Item ${itemIdx + 1}`}
                                                            value={item}
                                                            disabled={disabled}
                                                            onChange={(e) => handleUpdateArrayItem(entry.id, itemIdx, e.target.value)}
                                                            style={{
                                                                flex: "1 1 auto",
                                                                minWidth: 0,
                                                                padding: "6px 8px",
                                                                fontSize: "0.82rem",
                                                                backgroundColor: "rgba(2, 6, 23, 0.9)",
                                                                border: "1px solid rgba(148, 163, 184, 0.25)",
                                                                borderRadius: "4px",
                                                                color: "#f1f5f9",
                                                                outline: "none",
                                                            }}
                                                        />
                                                        <button
                                                            type="button"
                                                            disabled={disabled}
                                                            onClick={() => handleRemoveArrayItem(entry.id, itemIdx)}
                                                            style={{
                                                                padding: "4px 8px",
                                                                fontSize: "0.75rem",
                                                                color: "#fca5a5",
                                                                background: "rgba(239, 68, 68, 0.12)",
                                                                border: "1px solid rgba(239, 68, 68, 0.25)",
                                                                borderRadius: "4px",
                                                                cursor: disabled ? "not-allowed" : "pointer",
                                                            }}
                                                        >
                                                            ✕
                                                        </button>
                                                    </div>
                                                ))
                                            )}

                                            <button
                                                type="button"
                                                disabled={disabled}
                                                onClick={() => handleAddArrayItem(entry.id)}
                                                style={{
                                                    alignSelf: "flex-start",
                                                    marginTop: "4px",
                                                    padding: "5px 10px",
                                                    fontSize: "0.76rem",
                                                    fontWeight: 600,
                                                    color: "#38bdf8",
                                                    background: "rgba(56, 189, 248, 0.1)",
                                                    border: "1px dashed rgba(56, 189, 248, 0.35)",
                                                    borderRadius: "4px",
                                                    cursor: disabled ? "not-allowed" : "pointer",
                                                }}
                                            >
                                                + Adicionar Item ao Array
                                            </button>
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}

                    {/* Botão Adicionar Campo */}
                    <button
                        type="button"
                        disabled={disabled}
                        onClick={handleAddEntry}
                        style={{
                            padding: "9px 14px",
                            fontSize: "0.84rem",
                            fontWeight: 600,
                            color: "#e0f2fe",
                            background: "rgba(3, 105, 161, 0.25)",
                            border: "1px dashed rgba(125, 211, 252, 0.5)",
                            borderRadius: "6px",
                            cursor: disabled ? "not-allowed" : "pointer",
                            textAlign: "center",
                        }}
                    >
                        + Adicionar Campo Extra
                    </button>
                </div>
            ) : (
                /* Modo JSON Bruto */
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <textarea
                        rows={5}
                        value={rawText}
                        disabled={disabled}
                        onChange={handleRawTextChange}
                        placeholder='{\n  "category": "art",\n  "tags": ["digital", "3d"]\n}'
                        style={{
                            width: "100%",
                            minWidth: 0,
                            padding: "10px 12px",
                            fontSize: "0.85rem",
                            fontFamily: "monospace",
                            backgroundColor: "rgba(2, 6, 23, 0.9)",
                            border: "1px solid rgba(148, 163, 184, 0.35)",
                            borderRadius: "6px",
                            color: "#f1f5f9",
                            outline: "none",
                            resize: "vertical",
                            boxSizing: "border-box",
                        }}
                    />
                    <span style={{ fontSize: "0.75rem", color: "#94a3b8" }}>
                        Insira um JSON válido com pares chave: valor.
                    </span>
                </div>
            )}
        </div>
    );
}


export default function CollectionForm({
    collectionForm,
    collections,
    setCollectionForm,
    setCollections,
    errors = {},
}) {
    const API_URL = process.env.NEXT_PUBLIC_API_URL;
    // Rastreamento de refs para geração dinâmica e reativa de hashes (media_hash e reference_hash)
    // Evita loops de efeitos, re-renderizações desnecessárias e sobrescrita de edições manuais ou valores do banco
    const lastLoadedCollectionIdRef = useRef(collectionForm.id);
    const lastMediaRef = useRef(collectionForm.media);
    const lastReferenceRef = useRef(collectionForm.reference);
    const loadingCount = useRef(0);
    const [loading, setLoading] = useState(false);
    const [selectedCollectionId, setSelectedCollectionId] = useState("");
    const [message, setMessage] = useState("");
    const beginLoading = () => { loadingCount.current += 1; setLoading(true); };
    const endLoading = () => { loadingCount.current = Math.max(0, loadingCount.current - 1); setLoading(loadingCount.current > 0); };
    const CONTRACT_ID = getContractId() || "(não configurado)";
    const NETWORK = getNetwork();

    const [network, setNetwork] = useState(
        process.env.NEXT_PUBLIC_NEAR_NETWORK || "testnet"
    );

    const handleMediaHashChange = useCallback((hash) => {
        setCollectionForm((prev) => (prev.mediaHash === hash ? prev : { ...prev, mediaHash: hash }));
    }, []);

    const handleReferenceHashChange = useCallback((hash) => {
        setCollectionForm((prev) => (prev.referenceHash === hash ? prev : { ...prev, referenceHash: hash }));
    }, []);

    useAutoSha256Hash({
        recordId: collectionForm.id,
        sourceValue: collectionForm.media,
        onHashChange: handleMediaHashChange,
    });

    useAutoSha256Hash({
        recordId: collectionForm.id,
        sourceValue: collectionForm.reference,
        onHashChange: handleReferenceHashChange,
    });

    const loadCollections = async () => {
        try {
            beginLoading();
            const response = await fetch(`${API_URL}/api/collections?network=${encodeURIComponent(network)}`, { cache: "no-store" });
            const data = await response.json();
            if (!response.ok) throw new Error(data?.error || "Não foi possível carregar as coleções.");
            console.log('data: ', data);
            setCollections(Array.isArray(data) ? data : []);
        } catch (error) { setMessage(error.message + ' (loadCollections)'); }
        finally { endLoading(); }
    };

    const saveCollection = async (event) => {
        event.preventDefault();
        try {
            // Validação de Hashes (media_hash e reference_hash) no frontend com lógica pura reutilizada
            const hashValidation = validateHashes([
                { value: collectionForm.mediaHash, name: "Hash da Mídia (media_hash)" },
                { value: collectionForm.referenceHash, name: "Hash da Referência (reference_hash)" },
            ]);
            if (!hashValidation.isValid) {
                setMessage(`Erro de validação: ${hashValidation.errors.join(" ")}`);
                return;
            }
            // Parse, sanitização (remoção de chaves vazias, prevenção de duplicatas) e validação de JSON no frontend
            let sanitizedExtra = null;
            if (collectionForm.extra && collectionForm.extra.trim()) {
                const extraValidation = sanitizeAndValidateJson(collectionForm.extra);
                if (!extraValidation.isValid) {
                    setMessage(`Erro no campo Extra: ${extraValidation.error}`);
                    return;
                }
                sanitizedExtra = extraValidation.sanitizedJson;
            }

            beginLoading();

            const editing = Boolean(collectionForm.id);
            const response = await fetch(editing ? `${API_URL}/api/collections/${collectionForm.id}` : `${API_URL}/api/collections`, {
                method: editing ? "PUT" : "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    name: collectionForm.name.trim(),
                    title: collectionForm.title.trim() || null,
                    description: collectionForm.description.trim() || null,
                    media: collectionForm.media.trim() || null,
                    mediaHash: collectionForm.mediaHash.trim() || null,
                    copies: collectionForm.copies !== "" ? Number(collectionForm.copies) : null,
                    maxCopies: Number(collectionForm.maxCopies) || 1,
                    extra: sanitizedExtra,
                    reference: collectionForm.reference.trim() || null,
                    referenceHash: collectionForm.referenceHash.trim() || null,
                    network: network,
                    contractId: CONTRACT_ID
                }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data?.error || "Não foi possível salvar a coleção.");
            setCollectionForm({
                id: null,
                name: "",
                title: "",
                description: "",
                media: "",
                mediaHash: "",
                copies: "",
                maxCopies: "",
                extra: "",
                reference: "",
                referenceHash: "",
            });
            setMessage(editing ? "Coleção atualizada." : "Coleção criada.");
            await loadCollections();
        } catch (error) { setMessage(error.message); }
        finally { endLoading(); }
    };

    const deleteCollection = async (id) => {
        if (!window.confirm("Excluir esta coleção? NFTs associados podem impedir a exclusão.")) return;
        try {
            beginLoading();
            const response = await fetch(`${API_URL}/api/collections/${id}`, { method: "DELETE" });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(data?.error || "Não foi possível excluir a coleção.");
            setMessage("Coleção excluída.");
            await loadCollections();
        } catch (error) { setMessage(error.message); }
        finally { endLoading(); }
    };

    useEffect(() => {
        loadCollections();
    }, [network]);

    return (
        <>
            <Card
                title="Coleções NFT (Padrão NEP-177)"
                style={{
                    color: "#f8fafc",
                    backgroundColor: "#020617",
                    border: "1px solid rgba(125, 211, 252, 0.25)",
                    borderRadius: "14px",
                    width: "100%",
                    boxSizing: "border-box",
                }}
            >
                <div
                    style={{
                        background: "rgba(15, 23, 42, 0.95)",
                        border: "1px solid rgba(125, 211, 252, 0.3)",
                        borderRadius: "12px",
                        padding: "20px",
                        marginBottom: "20px",
                        width: "100%",
                        boxSizing: "border-box",
                    }}
                >
                    <div style={{ marginBottom: "16px" }}>
                        <span
                            style={{
                                display: "block",
                                fontWeight: 700,
                                fontSize: "0.95rem",
                                color: "#7dd3fc",
                                marginBottom: "4px",
                            }}
                        >
                            {collectionForm.id ? "Editar Coleção Existente" : "Nova Coleção NEP-177"}
                        </span>
                        <span style={{ display: "block", fontSize: "0.82rem", color: "#94a3b8" }}>
                            Preencha os metadados padrão da coleção na rede NEAR.
                        </span>
                    </div>

                    <form
                        onSubmit={saveCollection}
                        style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "14px",
                            width: "100%",
                        }}
                    >
                        <label
                            htmlFor="network"
                            style={{ display: "flex", flexDirection: "column", gap: "6px", width: "100%", fontSize: "0.88rem", fontWeight: 600, color: "#e2e8f0" }}
                        >
                            Rede NEAR
                            <select
                                id="network"
                                value={network}
                                onChange={(e) => setNetwork(e.target.value)}
                                style={{
                                    width: "100%",
                                    minWidth: 0,
                                    padding: "10px 12px",
                                    fontSize: "0.92rem",
                                    backgroundColor: "rgba(2, 6, 23, 0.8)",
                                    border: "1px solid rgba(148, 163, 184, 0.35)",
                                    borderRadius: "8px",
                                    color: "#f1f5f9",
                                    outline: "none",
                                    boxSizing: "border-box",
                                }}
                            >
                                <option value="testnet">Testnet</option>
                                <option value="mainnet">Mainnet</option>
                            </select>
                        </label>

                        <label style={{ display: "flex", flexDirection: "column", gap: "6px", width: "100%", fontSize: "0.88rem", fontWeight: 600, color: "#e2e8f0" }}>
                            Nome da coleção (único) *
                            <input
                                value={collectionForm.name}
                                onChange={(e) => setCollectionForm({ ...collectionForm, name: e.target.value })}
                                required
                                placeholder="Ex: minha-colecao-nft"
                                style={{
                                    width: "100%",
                                    minWidth: 0,
                                    padding: "10px 12px",
                                    fontSize: "0.92rem",
                                    backgroundColor: "rgba(2, 6, 23, 0.8)",
                                    border: "1px solid rgba(148, 163, 184, 0.35)",
                                    borderRadius: "8px",
                                    color: "#f1f5f9",
                                    outline: "none",
                                    boxSizing: "border-box",
                                }}
                            />
                        </label>

                        <label style={{ display: "flex", flexDirection: "column", gap: "6px", width: "100%", fontSize: "0.88rem", fontWeight: 600, color: "#e2e8f0" }}>
                            Título padrão (title)
                            <input
                                placeholder="Ex. Arch Nemesis: Mail Carrier"
                                value={collectionForm.title}
                                onChange={(e) => setCollectionForm({ ...collectionForm, title: e.target.value })}
                                style={{
                                    width: "100%",
                                    minWidth: 0,
                                    padding: "10px 12px",
                                    fontSize: "0.92rem",
                                    backgroundColor: "rgba(2, 6, 23, 0.8)",
                                    border: "1px solid rgba(148, 163, 184, 0.35)",
                                    borderRadius: "8px",
                                    color: "#f1f5f9",
                                    outline: "none",
                                    boxSizing: "border-box",
                                }}
                            />
                        </label>

                        <label style={{ display: "flex", flexDirection: "column", gap: "6px", width: "100%", fontSize: "0.88rem", fontWeight: 600, color: "#e2e8f0" }}>
                            Descrição (description)
                            <textarea
                                value={collectionForm.description}
                                onChange={(e) => setCollectionForm({ ...collectionForm, description: e.target.value })}
                                rows={2}
                                placeholder="Descreva os detalhes da coleção..."
                                style={{
                                    width: "100%",
                                    minWidth: 0,
                                    padding: "10px 12px",
                                    fontSize: "0.92rem",
                                    backgroundColor: "rgba(2, 6, 23, 0.8)",
                                    border: "1px solid rgba(148, 163, 184, 0.35)",
                                    borderRadius: "8px",
                                    color: "#f1f5f9",
                                    outline: "none",
                                    resize: "vertical",
                                    fontFamily: "inherit",
                                    boxSizing: "border-box",
                                }}
                            />
                        </label>

                        <label style={{ display: "flex", flexDirection: "column", gap: "6px", width: "100%", fontSize: "0.88rem", fontWeight: 600, color: "#e2e8f0" }}>
                            Mídia (media URL)
                            <input
                                placeholder="https://..."
                                value={collectionForm.media}
                                onChange={(e) => setCollectionForm({ ...collectionForm, media: e.target.value })}
                                style={{
                                    width: "100%",
                                    minWidth: 0,
                                    padding: "10px 12px",
                                    fontSize: "0.92rem",
                                    backgroundColor: "rgba(2, 6, 23, 0.8)",
                                    border: "1px solid rgba(148, 163, 184, 0.35)",
                                    borderRadius: "8px",
                                    color: "#f1f5f9",
                                    outline: "none",
                                    boxSizing: "border-box",
                                }}
                            />
                        </label>

                        <div style={{ display: "flex", flexDirection: "column", gap: "6px", width: "100%" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <label htmlFor="mediaHashInput" style={{ fontSize: "0.88rem", fontWeight: 600, color: "#e2e8f0" }}>
                                    Hash da Mídia (media_hash)
                                </label>
                                {collectionForm.mediaHash ? (
                                    isValidBase64(collectionForm.mediaHash) ? (
                                        <span style={{ fontSize: "0.76rem", color: "#34d399", fontWeight: 600 }}>✓ Base64 válido</span>
                                    ) : (
                                        <span style={{ fontSize: "0.76rem", color: "#f87171", fontWeight: 600 }}>⚠ Base64 inválido</span>
                                    )
                                ) : (
                                    <span style={{ fontSize: "0.76rem", color: "#64748b" }}>Auto (ao preencher mídia)</span>
                                )}
                            </div>
                            <div style={{ display: "flex", gap: "8px", width: "100%" }}>
                                <input
                                    id="mediaHashInput"
                                    placeholder="Base64 SHA-256 (automático ou edição manual)"
                                    value={collectionForm.mediaHash}
                                    onChange={(e) => setCollectionForm({ ...collectionForm, mediaHash: e.target.value })}
                                    style={{
                                        flex: "1 1 0%",
                                        width: "auto",
                                        minWidth: 0,
                                        padding: "10px 12px",
                                        fontSize: "0.9rem",
                                        backgroundColor: "rgba(2, 6, 23, 0.7)",
                                        border: "1px solid rgba(148, 163, 184, 0.35)",
                                        borderRadius: "8px",
                                        color: "#f1f5f9",
                                        outline: "none",
                                        boxSizing: "border-box",
                                    }}
                                />
                                {collectionForm.media && (
                                    <button
                                        type="button"
                                        title="Recalcular SHA-256 da URL de mídia"
                                        onClick={async () => {
                                            const h = await sha256Base64(collectionForm.media);
                                            if (h) setCollectionForm((prev) => ({ ...prev, mediaHash: h }));
                                        }}
                                        style={{
                                            flex: "0 0 auto",
                                            width: "auto",
                                            minWidth: "fit-content",
                                            whiteSpace: "nowrap",
                                            background: "rgba(239, 68, 68, 0.14)",
                                            border: "1px solid rgba(248, 113, 113, 0.45)",
                                            color: "#fecaca",
                                            borderRadius: "8px",
                                            padding: "0 12px",
                                            fontSize: "0.85rem",
                                            fontWeight: 500,
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                        }}
                                    >
                                        Recalcular
                                    </button>
                                )}



                            </div>
                        </div>

                        <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", width: "100%" }}>
                            <label style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 140px", minWidth: 0, fontSize: "0.88rem", fontWeight: 600, color: "#e2e8f0" }}>
                                Cópias padrão (copies)
                                <input
                                    type="number"
                                    placeholder="1"
                                    value={collectionForm.copies}
                                    onChange={(e) => setCollectionForm({ ...collectionForm, copies: e.target.value })}
                                    style={{
                                        width: "100%",
                                        minWidth: 0,
                                        padding: "10px 12px",
                                        fontSize: "0.92rem",
                                        backgroundColor: "rgba(2, 6, 23, 0.8)",
                                        border: "1px solid rgba(148, 163, 184, 0.35)",
                                        borderRadius: "8px",
                                        color: "#f1f5f9",
                                        outline: "none",
                                        boxSizing: "border-box",
                                    }}
                                />
                            </label>

                            <label style={{ display: "flex", flexDirection: "column", gap: "6px", flex: "1 1 140px", minWidth: 0, fontSize: "0.88rem", fontWeight: 600, color: "#e2e8f0" }}>
                                Máx. de cópias (maxCopies) *
                                <input
                                    type="number"
                                    value={collectionForm.maxCopies}
                                    onChange={(e) => setCollectionForm({ ...collectionForm, maxCopies: Number(e.target.value) })}
                                    required
                                    style={{
                                        width: "100%",
                                        minWidth: 0,
                                        padding: "10px 12px",
                                        fontSize: "0.92rem",
                                        backgroundColor: "rgba(2, 6, 23, 0.8)",
                                        border: "1px solid rgba(148, 163, 184, 0.35)",
                                        borderRadius: "8px",
                                        color: "#f1f5f9",
                                        outline: "none",
                                        boxSizing: "border-box",
                                    }}
                                />
                            </label>
                        </div>

                        {/* Construtor Estruturado para Metadados Extras (extra JSON) */}
                        <ExtraJsonBuilder
                            value={collectionForm.extra}
                            onChange={(newExtraJson) => setCollectionForm((prev) => ({ ...prev, extra: newExtraJson }))}
                            disabled={loading}
                        />

                        <label style={{ display: "flex", flexDirection: "column", gap: "6px", width: "100%", fontSize: "0.88rem", fontWeight: 600, color: "#e2e8f0" }}>
                            Referência (reference URL)
                            <input
                                placeholder="https://..."
                                value={collectionForm.reference}
                                onChange={(e) => setCollectionForm({ ...collectionForm, reference: e.target.value })}
                                style={{
                                    width: "100%",
                                    minWidth: 0,
                                    padding: "10px 12px",
                                    fontSize: "0.92rem",
                                    backgroundColor: "rgba(2, 6, 23, 0.8)",
                                    border: "1px solid rgba(148, 163, 184, 0.35)",
                                    borderRadius: "8px",
                                    color: "#f1f5f9",
                                    outline: "none",
                                    boxSizing: "border-box",
                                }}
                            />
                        </label>

                        <div style={{ display: "flex", flexDirection: "column", gap: "6px", width: "100%" }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                                <label htmlFor="refHashInput" style={{ fontSize: "0.88rem", fontWeight: 600, color: "#e2e8f0" }}>
                                    Hash da Referência (reference_hash)
                                </label>
                                {collectionForm.referenceHash ? (
                                    isValidBase64(collectionForm.referenceHash) ? (
                                        <span style={{ fontSize: "0.76rem", color: "#34d399", fontWeight: 600 }}>✓ Base64 válido</span>
                                    ) : (
                                        <span style={{ fontSize: "0.76rem", color: "#f87171", fontWeight: 600 }}>⚠ Base64 inválido</span>
                                    )
                                ) : (
                                    <span style={{ fontSize: "0.76rem", color: "#64748b" }}>Auto (ao preencher referência)</span>
                                )}
                            </div>
                            <div style={{ display: "flex", gap: "8px", width: "100%" }}>
                                <input
                                    id="refHashInput"
                                    placeholder="Base64 SHA-256 (automático ou edição manual)"
                                    value={collectionForm.referenceHash}
                                    onChange={(e) => setCollectionForm({ ...collectionForm, referenceHash: e.target.value })}
                                    style={{
                                        flex: "1 1 0%",
                                        width: "auto",
                                        minWidth: 0,
                                        padding: "10px 12px",
                                        fontSize: "0.9rem",
                                        backgroundColor: "rgba(2, 6, 23, 0.7)",
                                        border: "1px solid rgba(148, 163, 184, 0.35)",
                                        borderRadius: "8px",
                                        color: "#f1f5f9",
                                        outline: "none",
                                        boxSizing: "border-box",
                                    }}
                                />
                                {collectionForm.reference && (
                                    <button
                                        type="button"
                                        title="Recalcular SHA-256 da URL de referência"
                                        onClick={async () => {
                                            const h = await sha256Base64(collectionForm.reference);
                                            if (h) setCollectionForm((prev) => ({ ...prev, referenceHash: h }));
                                        }}
                                        style={{
                                            flex: "0 0 auto",
                                            width: "auto",
                                            minWidth: "fit-content",
                                            whiteSpace: "nowrap",
                                            background: "rgba(239, 68, 68, 0.14)",
                                            border: "1px solid rgba(248, 113, 113, 0.45)",
                                            color: "#fecaca",
                                            borderRadius: "8px",
                                            padding: "0 12px",
                                            fontSize: "0.85rem",
                                            fontWeight: 500,
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                        }}
                                    >
                                        Recalcular
                                    </button>
                                )}
                            </div>
                        </div>

                        <div
                            style={{
                                display: "flex",
                                gap: "10px",
                                flexWrap: "wrap",
                                marginTop: "6px",
                                width: "100%",
                            }}
                        >
                            <button
                                type="submit"
                                disabled={loading}
                                style={{
                                    flex: "1 1 160px",
                                    background: "#0369a1",
                                    border: "1px solid #0284c7",
                                    color: "#f8fafc",
                                    borderRadius: "8px",
                                    padding: "11px 16px",
                                    fontSize: "0.9rem",
                                    fontWeight: 600,
                                    cursor: loading ? "not-allowed" : "pointer",
                                    opacity: loading ? 0.65 : 1,
                                }}
                            >
                                {loading ? "Salvando..." : collectionForm.id ? "Salvar alterações" : "Criar coleção"}
                            </button>

                            <button
                                type="button"
                                disabled={loading}
                                onClick={() =>
                                    setCollectionForm({
                                        id: null,
                                        name: "",
                                        title: "",
                                        description: "",
                                        media: "",
                                        mediaHash: "",
                                        copies: "",
                                        maxCopies: "",
                                        extra: "",
                                        reference: "",
                                        referenceHash: "",
                                    })
                                }
                                style={{
                                    flex: "0 1 auto",
                                    background: "rgba(15, 23, 42, 0.9)",
                                    border: "1px solid rgba(125, 211, 252, 0.35)",
                                    color: "#e2e8f0",
                                    borderRadius: "8px",
                                    padding: "11px 16px",
                                    fontSize: "0.9rem",
                                    fontWeight: 500,
                                    cursor: loading ? "not-allowed" : "pointer",
                                    opacity: loading ? 0.65 : 1,
                                }}
                            >
                                Limpar
                            </button>

                            <button
                                type="button"
                                disabled={loading}
                                onClick={loadCollections}
                                style={{
                                    flex: "0 1 auto",
                                    background: "rgba(15, 23, 42, 0.9)",
                                    border: "1px solid rgba(125, 211, 252, 0.35)",
                                    color: "#7dd3fc",
                                    borderRadius: "8px",
                                    padding: "11px 16px",
                                    fontSize: "0.9rem",
                                    fontWeight: 500,
                                    cursor: loading ? "not-allowed" : "pointer",
                                    opacity: loading ? 0.65 : 1,
                                }}
                            >
                                Atualizar
                            </button>
                        </div>
                    </form>
                </div>

                {collections.length === 0 ? console.log(collections) && (
                    <div
                        style={{
                            padding: "20px",
                            textAlign: "center",
                            background: "rgba(15, 23, 42, 0.6)",
                            border: "1px dashed rgba(148, 163, 184, 0.3)",
                            borderRadius: "10px",
                            color: "#94a3b8",
                            fontSize: "0.9rem",
                        }}
                    >
                        Nenhuma coleção cadastrada.
                    </div>
                ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "12px", width: "100%" }}>
                        {collections.map((collection) => (
                            <article
                                key={collection.id}
                                style={{
                                    display: "flex",
                                    justifyContent: "space-between",
                                    alignItems: "center",
                                    gap: "12px",
                                    flexWrap: "wrap",
                                    background: "rgba(15, 23, 42, 0.85)",
                                    border: "1px solid rgba(125, 211, 252, 0.25)",
                                    borderRadius: "10px",
                                    padding: "14px 16px",
                                    width: "100%",
                                    boxSizing: "border-box",
                                }}
                            >
                                <div style={{ flex: "1 1 200px", minWidth: 0 }}>
                                    <h3 style={{ margin: "0 0 4px 0", fontSize: "1rem", fontWeight: 700, color: "#f8fafc", wordBreak: "break-word" }}>
                                        {collection.name}
                                    </h3>
                                    <p style={{ margin: "0 0 6px 0", fontSize: "0.86rem", color: "#cbd5e1", wordBreak: "break-word" }}>
                                        {collection.description || collection.title || "Sem descrição"}
                                    </p>
                                    <small style={{ display: "block", fontSize: "0.78rem", color: "#7dd3fc" }}>
                                        ID: {collection.id} · Máx Cópias: {collection.maxCopies}
                                    </small>
                                </div>

                                <div style={{ display: "flex", gap: "8px", flex: "0 0 auto", alignItems: "center" }}>
                                    <button
                                        type="button"
                                        disabled={loading}
                                        onClick={() =>
                                            setCollectionForm({
                                                id: collection.id,
                                                name: collection.name || "",
                                                title: collection.title || "",
                                                description: collection.description || "",
                                                media: collection.media || "",
                                                mediaHash: collection.mediaHash || "",
                                                copies: collection.copies ?? "",
                                                maxCopies: collection.maxCopies || 1,
                                                extra: collection.extra || "",
                                                reference: collection.reference || "",
                                                referenceHash: collection.referenceHash || "",
                                            })
                                        }
                                        style={{
                                            background: "rgba(3, 105, 161, 0.25)",
                                            border: "1px solid rgba(125, 211, 252, 0.45)",
                                            color: "#e0f2fe",
                                            borderRadius: "8px",
                                            padding: "8px 14px",
                                            fontSize: "0.85rem",
                                            fontWeight: 500,
                                            cursor: loading ? "not-allowed" : "pointer",
                                            whiteSpace: "nowrap",
                                        }}
                                    >
                                        Editar
                                    </button>

                                    <button
                                        type="button"
                                        disabled={loading}
                                        onClick={() => deleteCollection(collection.id)}
                                        style={{
                                            background: "rgba(239, 68, 68, 0.14)",
                                            border: "1px solid rgba(248, 113, 113, 0.45)",
                                            color: "#fecaca",
                                            borderRadius: "8px",
                                            padding: "8px 14px",
                                            fontSize: "0.85rem",
                                            fontWeight: 500,
                                            cursor: loading ? "not-allowed" : "pointer",
                                            whiteSpace: "nowrap",
                                        }}
                                    >
                                        Excluir
                                    </button>
                                </div>
                            </article>
                        ))}
                        {message}
                    </div>
                )}
            </Card>
        </>
    )
}

