/**
 * Idempotently bootstraps IAM roles, least-privilege policies, and the S3 bucket
 * in the official AWS Emulator (`aws-emulator` on https://127.0.0.1:9297).
 */
const {
  AttachRolePolicyCommand,
  CreatePolicyCommand,
  CreateRoleCommand,
  GetPolicyCommand,
  GetRoleCommand,
  IAMClient,
} = require('@aws-sdk/client-iam');
const { CreateBucketCommand, HeadBucketCommand, S3Client } = require('@aws-sdk/client-s3');
const { fromNodeProviderChain } = require('@aws-sdk/credential-providers');

async function main() {
  const endpoint = process.env.AWS_ENDPOINT_URL;
  if (!endpoint) {
    console.log('[init-aws-emulator] No AWS_ENDPOINT_URL set; skipping emulator bootstrap.');
    return;
  }

  const region = process.env.AWS_REGION || 'us-east-1';
  const bucket = process.env.STORAGE_BUCKET || 'online-boutique-assets';
  const credentials = fromNodeProviderChain({
    clientConfig: { region, endpoint },
  });

  const iam = new IAMClient({ region, endpoint, credentials });
  const s3 = new S3Client({
    region,
    endpoint,
    credentials,
    forcePathStyle: true,
  });

  // 1. Ensure S3 bucket exists
  try {
    await s3.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch {
    console.log(`[init-aws-emulator] Creating S3 bucket "${bucket}"...`);
    await s3.send(new CreateBucketCommand({ Bucket: bucket }));
  }

  // 2. Ensure least-privilege IAM policy exists
  const policyName = 'OnlineBoutiqueAppPolicy';
  const policyArn = `arn:aws:iam::000000000000:policy/${policyName}`;
  const policyDocument = JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Action: ['s3:ListBucket', 's3:GetBucketLocation'],
        Resource: `arn:aws:s3:::${bucket}`,
      },
      {
        Effect: 'Allow',
        Action: ['s3:GetObject', 's3:PutObject', 's3:DeleteObject'],
        Resource: `arn:aws:s3:::${bucket}/*`,
      },
      {
        Effect: 'Allow',
        Action: ['rds-db:connect'],
        Resource: `arn:aws:rds-db:${region}:000000000000:dbuser:*/iam_demo_user`,
      },
    ],
  });

  try {
    await iam.send(new GetPolicyCommand({ PolicyArn: policyArn }));
  } catch {
    console.log(`[init-aws-emulator] Creating IAM policy "${policyName}"...`);
    await iam.send(
      new CreatePolicyCommand({
        PolicyName: policyName,
        PolicyDocument: policyDocument,
      }),
    );
  }

  // 3. Ensure IAM roles exist (trusting emulator caller + EC2/ECS principals)
  const trustPolicy = JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: {
          AWS: 'arn:aws:iam::000000000000:user/emulator',
          Service: ['ec2.amazonaws.com', 'ecs-tasks.amazonaws.com'],
        },
        Action: 'sts:AssumeRole',
      },
    ],
  });

  const roles = [
    'online-boutique-eks-irsa-role',
    'online-boutique-ecs-task-role',
    'online-boutique-ec2-instance-role',
  ];

  for (const roleName of roles) {
    try {
      await iam.send(new GetRoleCommand({ RoleName: roleName }));
    } catch {
      console.log(`[init-aws-emulator] Creating IAM role "${roleName}"...`);
      await iam.send(
        new CreateRoleCommand({
          RoleName: roleName,
          AssumeRolePolicyDocument: trustPolicy,
        }),
      );
    }

    await iam.send(
      new AttachRolePolicyCommand({
        RoleName: roleName,
        PolicyArn: policyArn,
      }),
    );
  }

  console.log(`[init-aws-emulator] Ready: bucket="${bucket}", roles=${roles.join(', ')}`);
}

main().catch((err) => {
  console.error('[init-aws-emulator] Failed:', err);
  process.exit(1);
});
