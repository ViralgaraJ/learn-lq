import { NextResponse } from 'next/server';

// Mock OAuth callback — always approves the user in dev
export async function POST() {
    return NextResponse.json({ success: true, message: 'User authenticated (mock)' }, { status: 200 });
}
