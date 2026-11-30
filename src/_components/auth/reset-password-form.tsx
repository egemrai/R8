"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import * as z from "zod"
import { Button } from "@/_components/ui/button"
import {
    Card,
    CardContent,
    CardDescription,
    CardFooter,
    CardHeader,
    CardTitle,
} from "@/_components/ui/card"
import {
    Field,
    FieldError,
    FieldGroup,
    FieldLabel,
} from "@/_components/ui/field"
import { Input } from "@/_components/ui/input"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { authClient } from "@/lib/auth-client"
import { useEffect, useState } from "react"
import { Eye, EyeOff } from "lucide-react"

export function ResetPasswordForm() {

    const router = useRouter()

    const {
        data: session,
        isPending,
    } = authClient.useSession()


    useEffect(() => {
        if (!isPending && session) {
            router.replace("/")
        }
    }, [isPending, session, router])

    const searchParams = useSearchParams()
    const token = searchParams.get("token")
    const hasInvalidLink = !token || searchParams.has("error")

    const [newPasswordInputType, setNewPasswordInputType] = useState<"text" | "password">('password')
    const [confirmPasswordInputType, setConfirmPasswordInputType] = useState<"text" | "password">('password')

    const formSchema = z.object({
        newPassword: z
            .string()
            .min(1, "New password must be at least 1 characters.")
            .max(32, "New password must be at most 32 characters."),
        confirmPassword: z
            .string()
            .min(1, "Confirm password must be at least 1 characters.")
            .max(32, "Confirm password must be at most 32 characters."),
    }).refine((data) => data.newPassword === data.confirmPassword, {
        message: "Passwords do not match.",
        path: ["confirmPassword"], // hata confirmPassword alanına yazılır
    })

    const form = useForm<z.infer<typeof formSchema>>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            newPassword: "",
            confirmPassword: '',
        },
    })

    async function onSubmit(formData: z.infer<typeof formSchema>) {
        if (isPending || session || hasInvalidLink || !token) return

        try {
            const { error } = await authClient.resetPassword({
                newPassword: formData.newPassword,
                token,
            })

            if (error) {
                if (error.code === "INVALID_TOKEN") {
                    router.replace("/reset-password?error=INVALID_TOKEN")
                    return
                }

                throw new Error(
                    error.message || "Failed to reset your password."
                )
            }

            form.reset()
            toast.success("Password reset successfully. Please sign in.")
            router.replace("/sign-in")
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : "Failed to reset your password. Please try again."
            )
        }
    }

    if (hasInvalidLink) {
        return (
            <Card className="w-full sm:max-w-md">
                <CardHeader>
                    <CardTitle>Reset link unavailable</CardTitle>
                    <CardDescription>
                        This link is missing, invalid, expired, or already used.
                        Please request a new password reset link.
                    </CardDescription>
                </CardHeader>

                <CardFooter>
                    <Button asChild variant="outline">
                        <Link href="/send-reset-password">
                            Request a new link
                        </Link>
                    </Button>
                </CardFooter>
            </Card>
        )
    }

    return (
        <Card className="w-full sm:max-w-md ">
            <CardHeader className="flex flex-col items-center "> {/* text-center justify-center*/}

            </CardHeader>
            <CardContent>
                <form id="get-reset-password-URL-form" onSubmit={form.handleSubmit(onSubmit)}>
                    <FieldGroup>
                        <Field data-invalid={!!form.formState.errors.newPassword}>
                            <FieldLabel htmlFor="newPassword">
                                New password
                            </FieldLabel>

                            <div className="relative">
                                <Input
                                    className="pr-10"
                                    id="newPassword"
                                    aria-invalid={!!form.formState.errors.newPassword}
                                    placeholder="..."
                                    autoComplete="new-password"
                                    disabled={form.formState.isSubmitting}
                                    type={newPasswordInputType}
                                    {...form.register("newPassword")}
                                // {...form.register("newPassword", {
                                //     onChange: (e) => {
                                //         toast.success(`${e.currentTarget.value}`)
                                //     },
                                // })}
                                />

                                <button
                                    type="button"
                                    onClick={() =>
                                        setNewPasswordInputType(prev =>
                                            prev === "password" ? "text" : "password"
                                        )
                                    }
                                    className="absolute right-4 top-1/2 -translate-y-1/2"
                                >
                                    {newPasswordInputType === "password" ? (
                                        <EyeOff className="h-4 w-4" />
                                    ) : (
                                        <Eye className="h-4 w-4" />
                                    )}
                                </button>
                            </div>

                            {form.formState.errors.newPassword && (
                                <FieldError errors={[form.formState.errors.newPassword]} />
                            )}
                        </Field>

                        <Field data-invalid={!!form.formState.errors.confirmPassword}>
                            <FieldLabel htmlFor="confirmPassword">
                                Confirm password
                            </FieldLabel>

                            <div className="relative">
                                <Input
                                    className="pr-10"
                                    id="confirmPassword"
                                    aria-invalid={!!form.formState.errors.confirmPassword}
                                    placeholder="..."
                                    autoComplete="new-password"
                                    disabled={form.formState.isSubmitting}
                                    type={confirmPasswordInputType}
                                    {...form.register("confirmPassword")}
                                />

                                <button
                                    type="button"
                                    onClick={() =>
                                        setConfirmPasswordInputType(prev =>
                                            prev === "password" ? "text" : "password"
                                        )
                                    }
                                    className="absolute right-4 top-1/2 -translate-y-1/2"
                                >
                                    {confirmPasswordInputType === "password" ? (
                                        <EyeOff className="h-4 w-4" />
                                    ) : (
                                        <Eye className="h-4 w-4" />
                                    )}
                                </button>
                            </div>

                            {form.formState.errors.confirmPassword && (
                                <FieldError errors={[form.formState.errors.confirmPassword]} />
                            )}
                        </Field>

                    </FieldGroup>
                </form>
            </CardContent>
            <CardFooter>
                <Field orientation="vertical">

                    <Button
                        className="bg-blue-500"
                        type="submit"
                        variant="outline"
                        form="get-reset-password-URL-form"
                        disabled={
                            form.formState.isSubmitting ||
                            isPending ||
                            Boolean(session)
                        }
                    >
                        {form.formState.isSubmitting
                            ? "Resetting..."
                            : "Reset password"}
                    </Button>
                    <Link className="text-center underline" href={`/sign-up`}>
                        Sign up
                    </Link>
                    <Link className="text-center underline" href={`/sign-in`}>
                        Sign in
                    </Link>
                </Field>
            </CardFooter>
        </Card>
    )
}

