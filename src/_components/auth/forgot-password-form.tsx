"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { Controller, useForm } from "react-hook-form"
import { toast } from "sonner"
import * as z from "zod"
import { Button } from "@/_components/ui/button"
import {
    Card,
    CardContent,
    CardFooter,
    CardHeader,
} from "@/_components/ui/card"
import {
    Field,
    FieldError,
    FieldGroup,
    FieldLabel,
} from "@/_components/ui/field"
import { Input } from "@/_components/ui/input"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { authClient } from "@/lib/auth-client"
import { useEffect, useState } from "react"

export function ForgotPasswordForm() {

    const router = useRouter()
    const [retryIn, setRetryIn] = useState(0)

    const {
        data: session,
        isPending,
    } = authClient.useSession()


    useEffect(() => {
        if (!isPending && session) {
            router.replace("/")
        }
    }, [isPending, session, router])

    useEffect(() => {
        if (retryIn === 0) return

        const timeout = window.setTimeout(() => {
            setRetryIn(previous => Math.max(0, previous - 1))
        }, 1000)

        return () => window.clearTimeout(timeout)
    }, [retryIn])

    const formSchema = z.object({
        email: z.string().trim().email("Invalid email address."),
    })

    const form = useForm<z.infer<typeof formSchema>>({
        resolver: zodResolver(formSchema),
        defaultValues: {
            email: '',
        },
    })

    async function onSubmit(formData: z.infer<typeof formSchema>) {
        if (isPending || session || retryIn > 0) return

        try {
            const { error } = await authClient.requestPasswordReset({
                email: formData.email,
                redirectTo: "/reset-password",
                fetchOptions: {
                    onError: ({ response }) => {
                        if (response.status !== 429) return

                        const retryAfter = Number(
                            response.headers.get("Retry-After") ||
                            response.headers.get("X-Retry-After")
                        )

                        if (Number.isFinite(retryAfter) && retryAfter > 0) {
                            setRetryIn(Math.ceil(retryAfter))
                        }
                    },
                },
            })

            if (error) {
                throw new Error(
                    error.message || "Failed to request a password reset."
                )
            }

            setRetryIn(60)
            toast.success(
                "If an account exists with this email, a reset link has been sent."
            )
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : "Failed to request a password reset. Please try again."
            )
        }
    }

    return (
        <Card className="w-full sm:max-w-md ">
            <CardHeader className="flex flex-col items-center "> {/* text-center justify-center*/}

            </CardHeader>
            <CardContent>
                <form id="get-reset-password-URL-form" onSubmit={form.handleSubmit(onSubmit)}>
                    <FieldGroup>
                        <Controller
                            name="email"
                            control={form.control}
                            render={({ field, fieldState }) => (
                                <Field data-invalid={fieldState.invalid}>
                                    <FieldLabel htmlFor="email">
                                        Email
                                    </FieldLabel>
                                    <Input
                                        {...field}
                                        id="email"
                                        type="email"
                                        aria-invalid={fieldState.invalid}
                                        placeholder="you@example.com"
                                        autoComplete="email"
                                        disabled={form.formState.isSubmitting}
                                    />
                                    {fieldState.invalid && (
                                        <FieldError errors={[fieldState.error]} />
                                    )}
                                </Field>
                            )}
                        />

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
                            Boolean(session) ||
                            retryIn > 0
                        }
                    >
                        {form.formState.isSubmitting
                            ? "Sending..."
                            : retryIn > 0
                                ? `Resend in ${retryIn}s`
                                : "Send reset link"}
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

