import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { cancelWorkerJob, resumeWorkerJob } from "@/lib/worker-client";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const controlSchema = z.object({
  action: z.enum(["resume", "cancel"]),
});

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = await req.json();
    const parsed = controlSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { ok: false, error: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const existing = await prisma.scanJob.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { ok: false, error: "Tarama işi bulunamadı." },
        { status: 404 }
      );
    }

    const { action } = parsed.data;
    try {
      if (action === "resume") {
        await resumeWorkerJob(id);
      } else {
        await cancelWorkerJob(id);
      }
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Worker kontrol komutu başarısız.";
      return NextResponse.json(
        { ok: false, error: message },
        { status: 503 }
      );
    }

    const updatedJob = await prisma.scanJob.update({
      where: { id },
      data:
        action === "resume"
          ? {
              status: "RUNNING",
              errorMessage: null,
              statusMessage: "Doğrulama sonrası tarama devam ettiriliyor...",
            }
          : {
              status: "CANCELLED",
              completedAt: new Date(),
              statusMessage: "Tarama kullanıcı tarafından iptal edildi.",
            },
    });

    return NextResponse.json({
      ok: true,
      job: updatedJob,
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "İş kontrolü sırasında hata oluştu.",
      },
      { status: 500 }
    );
  }
}
