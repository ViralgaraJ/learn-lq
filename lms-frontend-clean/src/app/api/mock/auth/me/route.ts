import { NextRequest, NextResponse } from 'next/server';

// Hardcoded email → role map for dev/mock usage
const EMAIL_ROLES: Record<string, string> = {
    'madurangarathnamalala@gmail.com': 'EMPLOYEE',
    // Add more here as needed, e.g.:
    // 'admin@company.com': 'ADMIN',
    // 'hr@company.com': 'HR',
};

export async function GET(req: NextRequest) {
    const email = req.nextUrl.searchParams.get('email') ?? '';

    // Check hardcoded map first, then fall back to email-name heuristics
    let role = EMAIL_ROLES[email.toLowerCase()];
    if (!role) {
        if (email.includes('admin')) role = 'ADMIN';
        else if (email.includes('hr')) role = 'HR';
        else role = 'EMPLOYEE';
    }

    return NextResponse.json({
        id: 'mock-user-id',
        email,
        fullName: 'Mock User',
        role,
        companyId: 'mock-company-id',
        department: 'Engineering',
        status: 'ACTIVE',
    });
}
