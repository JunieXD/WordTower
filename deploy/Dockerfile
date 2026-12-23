# Everything is ready when it gets here (scripts/deploy.sh): the pages built, the packages in place,
# and Node runs the TypeScript as it is.
# Docker's official image, from a place the server can always reach.
FROM public.ecr.aws/docker/library/node:26-alpine
WORKDIR /app
COPY . .
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["node", "server/main.ts"]
