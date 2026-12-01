import React, { useState } from "react";
import { 
    call, 
    yoctoToNear,
    nearToYocto
} from "../services/near";

export default function NftApproveForm() {
  const [tokenId, setTokenId] = useState("");
  const [accountId, setAccountId] = useState("");
  const [priceNear, setPriceNear] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);


  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setFeedback(null);

    try {
      const args = {
        token_id: tokenId.trim(),
        account_id: accountId.trim(),
      };

      // Se houver preço, envia o JSON serializado no campo `msg` (dispara nft_on_approve no marketplace)
      if (priceNear && Number(priceNear) > 0) {
        args.msg = JSON.stringify({
          price: nearToYocto(priceNear),
        });
      }

      // Usa os valores padrão da sua função: depositNear = "0.006", gas = "100000000000000"
      await call("nft_approve", args);

      setFeedback({
        type: "success",
        text: `Marketplace ${accountId} aprovado com sucesso para o token #${tokenId}!`,
      });
      setTokenId("");
      setPriceNear("");
    } catch (err) {
      setFeedback({
        type: "error",
        text: err?.message || "Erro ao aprovar o marketplace.",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <h3>Aprovar Marketplace</h3>

      <div>
        <label htmlFor="tokenId">ID do Token *</label>
        <input
          id="tokenId"
          type="text"
          value={tokenId}
          onChange={(e) => setTokenId(e.target.value)}
          placeholder="Ex: 1"
          required
        />
      </div>

      <div>
        <label htmlFor="accountId">Conta do Marketplace *</label>
        <input
          id="accountId"
          type="text"
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          placeholder="Ex: market.mintbase1.near"
          required
        />
      </div>

      <div>
        <label htmlFor="priceNear">Preço de venda em NEAR (opcional)</label>
        <input
          id="priceNear"
          type="number"
          step="any"
          min="0"
          value={priceNear}
          onChange={(e) => setPriceNear(e.target.value)}
          placeholder="Ex: 2.5"
        />
      </div>

      <button type="submit" disabled={loading}>
        {loading ? "Assinando..." : "Aprovar Marketplace"}
      </button>

      {feedback && (
        <p style={{ color: feedback.type === "error" ? "red" : "green" }}>
          {feedback.text}
        </p>
      )}
    </form>
  );
}
