# 部署

线上只有一个容器，页面和接口都由它提供，旁边是 PostgreSQL。前面的反向代理负责 HTTPS。

## 更新

```bash
pnpm run deploy           # 发布最近一次提交
pnpm run deploy --seed    # 同时把 data/ 里的词典和题库写进去，删掉的题不再出
```

`scripts/deploy.sh` 在本机跑完检查、构建和浏览器测试，把成品传到服务器打成镜像，备份数据库（留最近 5 份），然后切换。新版本 60 秒内没有起来就自动换回上一个。切换时有两三秒打不开。题库在切换之前写进去，上一个版本也能用；换回上一个版本时题库不退回。

服务器地址和目录写在本机的 `.env` 里：`DEPLOY_HOST`、`DEPLOY_DIR`。

## 第一次

1. 建数据库和它的用户。
2. 在服务器上建好目录，按 [`deploy/env.example`](../deploy/env.example) 写好 `.env`，权限设成 600。
3. 按 [`deploy/nginx.conf`](../deploy/nginx.conf) 配反向代理。`X-Real-IP` 必须由它来写，登录限流按这个地址算。
4. `pnpm run deploy --seed`。

## 看用量

```bash
docker exec wordtower node scripts/stats.ts   # 在服务器上：最近七天的人数、答题数、模型花费，新来的人留下来没有，报错的和评分低的题，大家提的意见
```

防滥用的线都在 `shared/limits.ts`：不注册能玩多少题，注册后一天能答多少题、让模型批改多少句。模型一天总共能花多少 credits 由服务器 `.env` 里的 `MODEL_CREDITS_A_DAY` 决定，花完当天就不再出翻译题，别的照常。

## 帮别人处理账号

忘了密码、名字不合适、要注销，都在服务器上处理（记得密码的人自己能在“我的”里改密码和名字）。大家留的话在 `scripts/stats.ts` 的最后。换密码之前先核实是不是本人：对方说的词库名字、最高层数，和下面第一条查到的对不对得上。

```bash
docker exec wordtower node scripts/person.ts 小明                  # 看看这个人
docker exec wordtower node scripts/person.ts 小明 password         # 换一个新密码，告诉对方
docker exec wordtower node scripts/person.ts 小明 rename 小明同学
docker exec wordtower node scripts/person.ts 小明 delete 小明      # 账号和所有记录，不能恢复
```

## 出问题时

```bash
docker logs --tail 100 wordtower                  # 日志，每行一个 JSON；“In a browser” 是用户浏览器里的报错
docker compose --env-file .version up -d          # 在部署目录里，按 .version 的版本重新启动
```

换回上一个版本：把 `.version` 改成 `docker images wordtower` 里的另一个，再执行上面第二条。

恢复备份：停掉容器，然后

```bash
docker exec -i <postgres 容器> pg_restore -U <用户> -d wordtower --clean --if-exists < backups/<文件>.dump
```
