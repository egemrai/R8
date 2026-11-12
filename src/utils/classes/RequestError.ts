

//prisma transaction içinde hata koduna status de eklemek için class -> RequestError adıyla ayrıntılı ss dc'de utils içinde var
export class RequestError extends Error {
    constructor(
        message: string,
        readonly status: number
    ) {
        super(message)
    }
}