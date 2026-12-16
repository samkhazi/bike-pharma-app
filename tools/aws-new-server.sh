#!/bin/bash
# 28w  AWS move, step 4: makes the NEW bikepharma.com server in Mumbai (ap-south-1).
# Run in AWS CloudShell, logged in to the Bikepharma AWS account:
#   curl -fsSL https://raw.githubusercontent.com/samkhazi/bike-pharma-app/<commit>/tools/aws-new-server.sh | bash -s -- <your-IP> [ubuntu-version]
# <your-IP> = the number https://checkip.amazonaws.com shows in your own browser (not in CloudShell).
# Ubuntu defaults to 24.04, the same as the old server (aws-old-check.sh, 16 Dec 2026).
# Makes, or reuses what already exists, so it is safe to run again:
#   firewall bikepharma-web: 80/443 open to all; SSH 22 + CloudPanel 8443 only for your IP; 22 also for EC2 Instance Connect
#   login key bikepharma-key (file ~/bikepharma-key.pem inside CloudShell; never share it)
#   server bikepharma: t3.large (2 vCPU, 8 GB RAM), 300 GB gp3 encrypted disk that stays if the server is deleted,
#   delete protection on, IMDSv2 only; fixed IP (Elastic IP); nightly disk snapshot 3:00 AM IST, last 7 kept.
# Running it again with a new IP adds that IP to SSH + CloudPanel.
# Everything sits inside main() so bash reads the whole script before running it.
main() {
  local MYIP="${1:-}" UBU="${2:-24.04}" N=bikepharma TYPE=t3.large DISK=300
  local AMI="" v ROOTDEV VPC EIC SG IID ALLOC IP ROLE out t ACC
  if ! [[ "$MYIP" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ && "$UBU" =~ ^2[0-9]\.04$ ]]; then
    echo "Aise chalao (apna IP daal ke):  curl -fsSL <link> | bash -s -- 49.36.12.34"
    exit 1
  fi
  set -Eeuo pipefail
  trap 'echo; echo "!! Yahan ruk gaya (line $LINENO). Is poori screen ka screenshot Claude ko bhejo."' ERR
  export AWS_DEFAULT_REGION=ap-south-1 AWS_REGION=ap-south-1 AWS_PAGER=""
  say() { printf '\n== %s\n' "$*"; }

  ACC=$(aws sts get-caller-identity --query Account --output text)
  echo "== aws-new-server (28w): account ...${ACC: -4}, region Mumbai (ap-south-1), your IP $MYIP"

  say "1/6 Ubuntu $UBU image"
  for v in ebs-gp3 ebs-gp2; do
    AMI=$(aws ssm get-parameter --name "/aws/service/canonical/ubuntu/server/$UBU/stable/current/amd64/hvm/$v/ami-id" --query Parameter.Value --output text 2>/dev/null || true)
    [ -n "$AMI" ] && break
  done
  [ -n "$AMI" ] || { echo "!! Ubuntu $UBU image nahi mila. Screenshot Claude ko bhejo."; exit 1; }
  ROOTDEV=$(aws ec2 describe-images --image-ids "$AMI" --query 'Images[0].RootDeviceName' --output text)
  echo "   $AMI"

  say "2/6 Firewall"
  VPC=$(aws ec2 describe-vpcs --filters Name=isDefault,Values=true --query 'Vpcs[0].VpcId' --output text)
  [ "$VPC" != "None" ] || { echo "!! Mumbai mein default network (VPC) nahi hai. Screenshot Claude ko bhejo."; exit 1; }
  EIC=$( (curl -s https://ip-ranges.amazonaws.com/ip-ranges.json | jq -r '.prefixes[] | select(.region=="ap-south-1" and .service=="EC2_INSTANCE_CONNECT") | .ip_prefix' | head -1) || true)
  [ -n "$EIC" ] || EIC=13.233.177.0/29
  SG=$(aws ec2 describe-security-groups --filters Name=group-name,Values=$N-web Name=vpc-id,Values="$VPC" --query 'SecurityGroups[0].GroupId' --output text)
  if [ "$SG" = "None" ]; then
    SG=$(aws ec2 create-security-group --group-name $N-web --description "Bike Pharma web server" --vpc-id "$VPC" --query GroupId --output text)
    aws ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
      "IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=0.0.0.0/0,Description=web}]" \
      "IpProtocol=tcp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0,Description=web}]" \
      "IpProtocol=udp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0,Description=web}]" \
      "IpProtocol=tcp,FromPort=22,ToPort=22,IpRanges=[{CidrIp=$EIC,Description=AWS-browser-terminal}]" >/dev/null
  fi
  # your IP for SSH + CloudPanel (a rule that is already there is skipped)
  aws ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
    "IpProtocol=tcp,FromPort=22,ToPort=22,IpRanges=[{CidrIp=$MYIP/32,Description=Sam-SSH}]" >/dev/null 2>&1 || true
  aws ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
    "IpProtocol=tcp,FromPort=8443,ToPort=8443,IpRanges=[{CidrIp=$MYIP/32,Description=Sam-CloudPanel}]" >/dev/null 2>&1 || true
  echo "   $SG: website sab ke liye; SSH + CloudPanel sirf $MYIP ke liye"

  say "3/6 Login key"
  if ! aws ec2 describe-key-pairs --key-names $N-key >/dev/null 2>&1; then
    aws ec2 create-key-pair --key-name $N-key --key-type ed25519 --query KeyMaterial --output text > ~/$N-key.pem
    chmod 400 ~/$N-key.pem
    echo "   $N-key bana, file ~/$N-key.pem (kisi ko mat bhejna)"
  else
    echo "   $N-key pehle se hai"
  fi

  say "4/6 Server $TYPE (2 vCPU, 8 GB RAM), $DISK GB disk"
  IID=$(aws ec2 describe-instances --filters Name=tag:Name,Values=$N Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[0].Instances[0].InstanceId' --output text)
  if [ "$IID" = "None" ]; then
    IID=$(aws ec2 run-instances --image-id "$AMI" --instance-type $TYPE --key-name $N-key --security-group-ids "$SG" \
      --block-device-mappings "[{\"DeviceName\":\"$ROOTDEV\",\"Ebs\":{\"VolumeSize\":$DISK,\"VolumeType\":\"gp3\",\"Encrypted\":true,\"DeleteOnTermination\":false}}]" \
      --metadata-options HttpTokens=required,HttpEndpoint=enabled \
      --disable-api-termination \
      --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$N}]" "ResourceType=volume,Tags=[{Key=Name,Value=$N-disk},{Key=backup,Value=daily}]" \
      --query 'Instances[0].InstanceId' --output text)
    echo "   $IID ban raha hai (1-2 minute)..."
  else
    echo "   $IID pehle se hai"
  fi
  aws ec2 start-instances --instance-ids "$IID" >/dev/null 2>&1 || true
  aws ec2 wait instance-running --instance-ids "$IID"
  echo "   chal raha hai"

  say "5/6 Fixed IP (Elastic IP)"
  ALLOC=$(aws ec2 describe-addresses --filters Name=tag:Name,Values=$N --query 'Addresses[0].AllocationId' --output text)
  [ "$ALLOC" != "None" ] || ALLOC=$(aws ec2 allocate-address --domain vpc --tag-specifications "ResourceType=elastic-ip,Tags=[{Key=Name,Value=$N}]" --query AllocationId --output text)
  aws ec2 associate-address --instance-id "$IID" --allocation-id "$ALLOC" >/dev/null
  IP=$(aws ec2 describe-addresses --allocation-ids "$ALLOC" --query 'Addresses[0].PublicIp' --output text)
  echo "   $IP"

  say "6/6 Roz raat disk ki copy (snapshot 3:00 AM IST, last 7 rakhe)"
  if [ -z "$(aws dlm get-lifecycle-policies --query "Policies[?Description=='$N nightly snapshot'].PolicyId" --output text)" ]; then
    aws dlm create-default-role --resource-type snapshot >/dev/null 2>&1 || true
    ROLE=$(aws iam get-role --role-name AWSDataLifecycleManagerDefaultRole --query Role.Arn --output text)
    for t in 1 2 3 4 5 6; do
      if out=$(aws dlm create-lifecycle-policy --description "$N nightly snapshot" --state ENABLED --execution-role-arn "$ROLE" \
        --policy-details '{"PolicyType":"EBS_SNAPSHOT_MANAGEMENT","ResourceTypes":["VOLUME"],"TargetTags":[{"Key":"backup","Value":"daily"}],"Schedules":[{"Name":"nightly","CopyTags":true,"CreateRule":{"Interval":24,"IntervalUnit":"HOURS","Times":["21:30"]},"RetainRule":{"Count":7}}]}' 2>&1); then
        echo "   ok"; break
      fi
      if [ "$t" = 6 ]; then echo "   !! snapshot plan nahi bana: $out"; else sleep 10; fi
    done
  else
    echo "   pehle se hai"
  fi

  printf '\n==========================================\n  NEW SERVER IP:  %s\n==========================================\n' "$IP"
  echo "Is screen ka screenshot Claude ko bhejo. Purana server waise hi chal raha hai."
}
main "$@"
