import { NextRequest, NextResponse } from "next/server";
import { verifyUser } from "@/lib/api-auth";
import { generateTotpSecret, generateOtpAuthUri } from "@/lib/totp";
import { apiError } from "@/lib/apiErrorResponse";

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyUser(req);
    if (!authResult.uid) {
      return NextResponse.json(
        { error: authResult.error || "Unauthorized" },
        { status: authResult.status || 401 }
      );
    }

    const secret = generateTotpSecret();
    const userEmail = authResult.userData?.email || "User";
    const issuer = "COBIL-ONE";
    const otpauthUrl = generateOtpAuthUri(userEmail, issuer, secret);

    return NextResponse.json(
      {
        success: true,
        secret,
        otpauthUrl,
        issuer,
        accountName: userEmail,
      },
      { status: 200 }
    );
  } catch (error: any) {
    return apiError(error);
  }
}
