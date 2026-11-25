import { Container } from "@/_components/egem-ui/Container"
import style from '../account.module.css'
import {
    Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle,
} from "@/_components/ui/card"
import Link from "next/link"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/_components/ui/dialog"
import { Button } from "@/_components/ui/button"
import AccountLeftPanel from "@/app/account/_components/account-left-panel"

export async function UserInfoPage() {

    return (
        <>

            <div>
                <Dialog >
                    <DialogTrigger asChild>
                        <Button>Open dialog</Button>
                    </DialogTrigger>
                    <DialogContent>
                        <DialogHeader>
                            <DialogTitle>Change password</DialogTitle>
                        </DialogHeader>

                        <p>Are you sure?</p>

                        <Button>Confirm</Button>
                    </DialogContent>

                </Dialog>
            </div>

        </>
    )

}

export default UserInfoPage
