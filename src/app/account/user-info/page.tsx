"use client"

import { useEffect, useState } from "react"
import { Check } from "lucide-react"
import { toast } from "sonner"
import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import * as z from "zod"

import { authClient } from "@/lib/auth-client"
import { Button } from "@/_components/ui/button"
import { Input } from "@/_components/ui/input"
import {
    Field,
    FieldError,
    FieldLabel,
} from "@/_components/ui/field"
import {
    Card,
    CardContent,
    CardHeader,
    CardTitle,
} from "@/_components/ui/card"
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from "@/_components/ui/dialog"

const changeEmailSchema = z.object({
    newEmail: z.string().trim().toLowerCase().email("Invalid email address."),
    confirmEmail: z.string().trim().toLowerCase().email("Invalid email address."),
}).refine(data => data.newEmail === data.confirmEmail, {
    message: "Email addresses do not match.",
    path: ["confirmEmail"],
})

export default function UserInfoPage() {
    const {
        data: session,
        isPending,
        error,
        refetch,
    } = authClient.useSession()

    const [isSending, setIsSending] = useState(false)
    const [isSent, setIsSent] = useState(false)
    const [retryIn, setRetryIn] = useState(0)
    const [isChangeEmailOpen, setIsChangeEmailOpen] = useState(false)

    const changeEmailForm = useForm<z.infer<typeof changeEmailSchema>>({
        resolver: zodResolver(changeEmailSchema),
        defaultValues: {
            newEmail: "",
            confirmEmail: "",
        },
    })

    // Sayfa açılınca ve diğer sekmeden dönünce doğrulama durumunu yeniler.
    useEffect(() => {
        const refreshSession = () => {
            void refetch({
                query: { disableCookieCache: true },
            })
        }

        refreshSession()
        window.addEventListener("focus", refreshSession)

        const callbackUrl = new URL(window.location.href)
        const verificationError = callbackUrl.searchParams.get("error")
        const emailChangeStep = callbackUrl.searchParams.get("emailChange")

        const clearEmailChangeStep = () => {
            const currentUrl = new URL(window.location.href)
            currentUrl.searchParams.delete("emailChange")
            window.history.replaceState(
                window.history.state,
                "",
                `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`
            )
        }

        if (verificationError) {
            toast.error(
                "Verification failed. Please request a new link."
            )
        } else if (emailChangeStep === "verify-new-email") {
            toast.info("One more step: verify your new email", {
                id: "email-change-next-step",
                description:
                    "Your request is approved. A verification link has been sent to your NEW email address. Open that inbox and click the link to finish changing your email.",
                duration: Infinity,
                closeButton: true,
                onDismiss: clearEmailChangeStep,
            })
        } else if (emailChangeStep === "complete") {
            toast.dismiss("email-change-next-step")
            toast.success("Your email address has been changed successfully.", {
                id: "email-change-complete",
            })
            clearEmailChangeStep()
        }

        return () => {
            window.removeEventListener("focus", refreshSession)
        }
    }, [refetch])

    // Başarılı gönderimden sonra yeniden gönderme sayacı.
    useEffect(() => {
        if (retryIn === 0) return

        const timeout = window.setTimeout(() => {
            setRetryIn(previous => Math.max(0, previous - 1))
        }, 1000)

        return () => window.clearTimeout(timeout)
    }, [retryIn])

    const sendVerificationEmail = async () => {
        if (
            !session ||
            session.user.emailVerified ||
            isSending ||
            retryIn > 0
        ) {
            return
        }

        setIsSending(true)

        try {
            const { error } = await authClient.sendVerificationEmail({
                email: session.user.email,
                callbackURL: "/account/user-info",
            })

            if (error) {
                toast.error(
                    error.message || "Failed to send verification email."
                )
                return
            }

            setIsSent(true)
            setRetryIn(60)
            toast.success("Verification email sent. Check your inbox.")
        } catch {
            toast.error("Failed to send verification email.")
        } finally {
            setIsSending(false)
        }
    }

    async function changeEmail(
        data: z.infer<typeof changeEmailSchema>
    ) {
        if (!session) return

        if (data.newEmail === session.user.email.toLowerCase()) {
            changeEmailForm.setError("newEmail", {
                message: "Enter a different email address.",
            })
            return
        }

        try {
            const { error } = await authClient.changeEmail({
                newEmail: data.newEmail,
                callbackURL: "/account/user-info?emailChange=verify-new-email",
            })

            if (error) {
                throw new Error(
                    error.message || "Failed to request an email change."
                )
            }

            toast.success(
                session.user.emailVerified
                    ? "Check your current email to approve the change, then verify your new email."
                    : "Check your new email address for a verification link."
            )

            changeEmailForm.reset()
            setIsChangeEmailOpen(false)
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : "Failed to request an email change. Please try again."
            )
        }
    }

    if (isPending) {
        return (
            <p className="text-sm text-muted-foreground">
                Loading account…
            </p>
        )
    }

    if (error) {
        return (
            <p role="alert" className="text-sm text-destructive">
                Failed to load account. Please refresh the page.
            </p>
        )
    }

    if (!session) {
        return (
            <p className="text-sm text-muted-foreground">
                Please sign in to view your account.
            </p>
        )
    }

    return (
        <Card>
            <CardHeader>
                <CardTitle>User info</CardTitle>
            </CardHeader>

            <CardContent>
                <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0">
                        <p className="text-sm font-medium">Email</p>
                        <p className="break-all text-sm text-muted-foreground">
                            {session.user.email}
                        </p>
                    </div>

                    {session.user.emailVerified ? (
                        <span className="inline-flex items-center gap-2 text-sm text-green-600">
                            Email verified
                            <Check className="size-4" aria-hidden="true" />
                        </span>
                    ) : (
                        <Dialog>
                            <DialogTrigger asChild>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                >
                                    Verify email
                                </Button>
                            </DialogTrigger>

                            <DialogContent>
                                <DialogHeader>
                                    <DialogTitle>Verify your email</DialogTitle>
                                    <DialogDescription>
                                        We will send a verification link to
                                        your account email address.
                                    </DialogDescription>
                                </DialogHeader>

                                <p className="break-all text-sm font-medium">
                                    {session.user.email}
                                </p>

                                {isSent && (
                                    <p
                                        role="status"
                                        className="text-sm text-muted-foreground"
                                    >
                                        Check your inbox and spam folder.
                                        The link expires in 1 hour.
                                    </p>
                                )}

                                <DialogFooter>
                                    <Button
                                        type="button"
                                        variant="outline"
                                        onClick={sendVerificationEmail}
                                        disabled={isSending || retryIn > 0}
                                    >
                                        {isSending
                                            ? "Sending…"
                                            : retryIn > 0
                                                ? `Resend in ${retryIn}s`
                                                : isSent
                                                    ? "Resend email"
                                                    : "Send verification email"}
                                    </Button>
                                </DialogFooter>
                            </DialogContent>
                        </Dialog>
                    )}
                </div>
                <div className="mt-4 flex justify-start">
                    <Dialog
                        open={isChangeEmailOpen}
                        onOpenChange={setIsChangeEmailOpen}
                    >
                        <DialogTrigger asChild>
                            <Button type="button" variant="outline" size="sm">
                                Change email
                            </Button>
                        </DialogTrigger>

                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>Change email</DialogTitle>

                                <DialogDescription>
                                    {session.user.emailVerified
                                        ? "Approve the change from your current email first, then verify your new address."
                                        : "Verify your new email address to complete the change."}
                                </DialogDescription>
                            </DialogHeader>

                            <form
                                onSubmit={changeEmailForm.handleSubmit(changeEmail)}
                                className="space-y-4"
                            >
                                <Field
                                    data-invalid={
                                        !!changeEmailForm.formState.errors.newEmail
                                    }
                                >
                                    <FieldLabel htmlFor="new-email">
                                        New email
                                    </FieldLabel>

                                    <Input
                                        {...changeEmailForm.register("newEmail")}
                                        id="new-email"
                                        type="email"
                                        autoComplete="email"
                                        placeholder="you@example.com"
                                        disabled={changeEmailForm.formState.isSubmitting}
                                        aria-invalid={
                                            !!changeEmailForm.formState.errors.newEmail
                                        }
                                    />

                                    {changeEmailForm.formState.errors.newEmail && (
                                        <FieldError
                                            errors={[
                                                changeEmailForm.formState.errors.newEmail,
                                            ]}
                                        />
                                    )}
                                </Field>

                                <Field
                                    data-invalid={
                                        !!changeEmailForm.formState.errors.confirmEmail
                                    }
                                >
                                    <FieldLabel htmlFor="confirm-email">
                                        Confirm new email
                                    </FieldLabel>

                                    <Input
                                        {...changeEmailForm.register("confirmEmail")}
                                        id="confirm-email"
                                        type="email"
                                        autoComplete="off"
                                        placeholder="you@example.com"
                                        disabled={changeEmailForm.formState.isSubmitting}
                                        aria-invalid={
                                            !!changeEmailForm.formState.errors.confirmEmail
                                        }
                                    />

                                    {changeEmailForm.formState.errors.confirmEmail && (
                                        <FieldError
                                            errors={[
                                                changeEmailForm.formState.errors.confirmEmail,
                                            ]}
                                        />
                                    )}
                                </Field>

                                <DialogFooter>
                                    <Button
                                        type="submit"
                                        variant="outline"
                                        disabled={changeEmailForm.formState.isSubmitting}
                                    >
                                        {changeEmailForm.formState.isSubmitting
                                            ? "Sending..."
                                            : "Continue"}
                                    </Button>
                                </DialogFooter>
                            </form>
                        </DialogContent>
                    </Dialog>
                </div>
            </CardContent>
        </Card>
    )
}
