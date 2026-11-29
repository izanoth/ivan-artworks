export const dynamic = 'force-dynamic';

import { NextResponse } from "next/server";
import prisma from "@/prisma";

const NO_CACHE_HEADERS = {
	"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
	Pragma: "no-cache",
	Expires: "0",
};

export async function GET(
	req: Request,
	{ params }: { params: Promise<{ id?: string[] }> }
) {
	try {
		const resolvedParams = await params;
		const tokenId = String(resolvedParams?.id?.[0] || "").trim();

		const url = new URL(req.url);
		const network = String(url.searchParams.get("network") || "").trim();
		const ownerId = String(url.searchParams.get("ownerId") || "").trim();
		const contractId = String(url.searchParams.get("contractId") || "").trim();

		const where: any = {};
		if (network) where.network = network;
		if (ownerId) where.ownerId = ownerId;
		if (contractId) where.contractId = contractId;

		// 1. Se o ID foi informado na rota (/api/tokens/123), retorna APENAS UM OBJETO
		if (tokenId) {
			where.id = tokenId;

			const token = await prisma.nftToken.findFirst({
				where,
				include: {
					collection: true,
				},
			});

			if (!token) {
				return NextResponse.json(
					{ error: "NFT não encontrado." },
					{ status: 404, headers: NO_CACHE_HEADERS }
				);
			}

			return NextResponse.json(token, { headers: NO_CACHE_HEADERS });
		}

		// 2. Se NÃO houver ID (/api/tokens), retorna A LISTA COM TODOS (respeitando filtros se houver)
		const tokens = await prisma.nftToken.findMany({
			where,
			orderBy: { createdAt: "desc" },
			include: {
				collection: true,
			},
		});

		return NextResponse.json(tokens, { headers: NO_CACHE_HEADERS });
	} catch (error: any) {
		console.error("tokens.get:", error);
		return NextResponse.json(
			{ error: "Não foi possível carregar os NFTs." },
			{ status: 500 }
		);
	}
}

